import type { Db } from '@/core/db/adapter';
import { normalizeText, splitDoctorName } from '@/core/utils/normalize';
import { ALIAS_DESCARTAR } from '@/core/db/seed/seed';
import type { EstadoEstudio } from '@/features/atenciones/atencion.schema';
import { GRUPO_METABOLICO } from '@/features/catalogos/catalogos.types';
import type { CatalogSnapshot } from '@/features/catalogos/snapshot';
import type { ParsedSheet, RawRow, RawValue } from './parser';

/** Campos que se resuelven por alias (import_aliases.campo). */
export type CampoAlias =
  | 'genero'
  | 'rango_edad_paciente'
  | 'rango_edad_padres'
  | 'escolaridad'
  | 'institucion'
  | 'paquete'
  | 'medio'
  | 'pediatra';

export interface AliasIndex {
  byCampo: Map<CampoAlias, Map<string, string>>;
  /** nombre normalizado (sin título) → id de pediatra vigente */
  pediatrasPorNombre: Map<string, string>;
  pediatraNoRecuerda?: string;
}

export async function loadAliasIndex(db: Db): Promise<AliasIndex> {
  const rows = await db.all<{ campo: CampoAlias; alias_norm: string; valor_id: string }>(
    'SELECT campo, alias_norm, valor_id FROM import_aliases',
  );
  const byCampo = new Map<CampoAlias, Map<string, string>>();
  for (const r of rows) {
    const m = byCampo.get(r.campo) ?? new Map<string, string>();
    m.set(r.alias_norm, r.valor_id);
    byCampo.set(r.campo, m);
  }
  // Un alias que apunte a un pediatra fusionado se redirige al que quedó.
  const peds = await db.all<{
    id: string;
    nombre_norm: string;
    fusionado_en: string | null;
    especial: string | null;
  }>('SELECT id, nombre_norm, fusionado_en, especial FROM pediatras');
  const destino = new Map(peds.map((p) => [p.id, p.fusionado_en ?? p.id]));
  const pm = byCampo.get('pediatra');
  if (pm) for (const [k, v] of pm) if (destino.has(v)) pm.set(k, destino.get(v)!);
  const pediatrasPorNombre = new Map(
    peds.filter((p) => !p.fusionado_en && !p.especial).map((p) => [p.nombre_norm, p.id]),
  );
  return {
    byCampo,
    pediatrasPorNombre,
    pediatraNoRecuerda: peds.find((p) => p.especial === 'NO_RECUERDA')?.id,
  };
}

export type Nivel = 'error' | 'advertencia';

export interface Problema {
  nivel: Nivel;
  campo: string;
  mensaje: string;
}

export interface Desconocido {
  campo: CampoAlias;
  /** Texto normalizado (clave de agrupación y del alias que se creará). */
  valorNorm: string;
  /** Texto tal como aparece la primera vez. */
  original: string;
}

export interface FilaMapeada {
  hoja: string;
  fila: number;
  folio: number | null;
  fecha: string | null;
  ref: string;
  valores: {
    generoId?: string;
    rangoEdadId?: string;
    madreRangoEdadId?: string;
    madreEscolaridadId?: string;
    padreRangoEdadId?: string;
    padreEscolaridadId?: string;
    institucionId?: string;
    paqueteId?: string;
    medioReferenciaId?: string;
    pediatraId?: string | null;
    zona?: string | null;
    contacto?: string | null;
  };
  estudios: { estudioId: string; estado: EstadoEstudio }[];
  /** Indicadores tal como venían en el Excel (para las pruebas golden). */
  crudos: { cardio: number; audi: number; visual: number; cadera: number; meta: string | null };
  problemas: Problema[];
  desconocidos: Desconocido[];
}

const num = (v: RawValue | undefined): number => {
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') return v;
  const m = /\d+/.exec(v); // tolera "0'" y similares (§1.4 #6)
  return m ? Number(m[0]) : 0;
};

const text = (v: RawValue | undefined): string => normalizeText(v ?? '');

/** Palabras clave para reconstruir estudios desde el texto del paquete (selección libre sin indicadores). */
const KEYWORDS: [RegExp, string][] = [
  [/AMPLIADO PLUS|\bMAP\b/, 'MAP'],
  [/AMPLIADO|\bMA\b/, 'MA'],
  [/BASICO|\bMB\b/, 'MB'],
  [/CARDIO/, 'CARDIO'],
  [/AUDI/, 'AUDI'],
  [/VISUAL/, 'VISUAL'],
  [/CADERA/, 'CADERA'],
];

/**
 * ¿El texto es una combinación de estudios ("TAMIZ AUDITIVO + T CADERA",
 * "TAMIZ VISUAL + CADERA")? Así se reconocen también las etiquetas que genera
 * la exportación compatible y combinaciones nuevas sin alias.
 */
export function esCombinacion(paquete: string): boolean {
  if (!estudiosDesdeTexto(paquete).length) return false;
  const resto = paquete
    .replace(
      /AMPLIADO PLUS|AMPLIADO|BASICO|CARDIOLOGICO|CARDIO|AUDITIVO|VISUAL|CADERA|METABOLICO|TAMIZ|\b(MAP|MA|MB|T|Y|DE)\b|\+/g,
      ' ',
    )
    .trim();
  return resto === '';
}

function estudiosDesdeTexto(paquete: string): string[] {
  const out: string[] = [];
  let rest = paquete;
  for (const [re, code] of KEYWORDS) {
    if (re.test(rest)) {
      out.push(code);
      rest = rest.replace(re, ' ');
      if (['MAP', 'MA', 'MB'].includes(code)) rest = rest.replace(/METABOLICO/, ' ');
    }
  }
  return out;
}

/**
 * Normaliza y valida cada fila (§7, paso 3). Las listas cerradas y los
 * catálogos se resuelven por alias; los derivados (CONTEO, PENDIENTE,
 * indicadores) solo sirven para reconstruir los estudios.
 */
export function mapSheet(
  sheet: ParsedSheet,
  archivo: string,
  s: CatalogSnapshot,
  idx: AliasIndex,
  mesArchivo: string | null,
): FilaMapeada[] {
  const estudioPorCode = new Map(s.estudios.map((e) => [e.code, e]));
  const porColumna = (col: string) => s.estudios.filter((e) => e.excelCol === col && !e.grupo);

  return sheet.rows.map((raw: RawRow): FilaMapeada => {
    const v = raw.values;
    const problemas: Problema[] = [];
    const desconocidos: Desconocido[] = [];
    const err = (campo: string, mensaje: string) => problemas.push({ nivel: 'error', campo, mensaje });
    const warn = (campo: string, mensaje: string) => problemas.push({ nivel: 'advertencia', campo, mensaje });

    const resolve = (campo: CampoAlias, valor: RawValue | undefined, columna: string): string | undefined => {
      const n = text(valor);
      const hit = idx.byCampo.get(campo)?.get(n);
      if (hit) return hit;
      if (campo === 'paquete' && esCombinacion(n)) {
        const libre = s.paquetes.find((p) => p.seleccionLibre && p.active);
        if (libre) return libre.id;
      }
      if (!n) {
        err(columna, `${columna} vacío`);
        return undefined;
      }
      desconocidos.push({ campo, valorNorm: n, original: String(valor).trim() });
      return undefined;
    };

    const folio = typeof v.FOLIO === 'number' ? v.FOLIO : Number(text(v.FOLIO)) || null;
    if (!folio) err('FOLIO', 'Folio inválido');
    if (!raw.fecha) err('FECHA', 'Fecha inválida');
    else if (mesArchivo && raw.fecha.slice(0, 7) !== mesArchivo) {
      warn('FECHA', `Fecha ${raw.fecha} fuera del mes del archivo`);
    }

    const valores: FilaMapeada['valores'] = {
      generoId: resolve('genero', v.GENERO, 'GENERO'),
      rangoEdadId: resolve('rango_edad_paciente', v.EDAD, 'EDAD'),
      madreRangoEdadId: resolve('rango_edad_padres', v.MAMA ?? 0, 'MAMA'),
      madreEscolaridadId: resolve('escolaridad', v.ESCOLARIDAD ?? 0, 'ESCOLARIDAD'),
      padreRangoEdadId: resolve('rango_edad_padres', v.PAPA ?? 0, 'PAPA'),
      padreEscolaridadId: resolve('escolaridad', v['ESCOLARDAD 2'] ?? 0, 'ESCOLARDAD 2'),
      institucionId: resolve('institucion', v.INSTITUCION, 'INSTITUCION'),
      paqueteId: resolve('paquete', v.PAQUETE, 'PAQUETE'),
      medioReferenciaId: resolve('medio', v.REFERIDO, 'REFERIDO'),
      pediatraId: null,
      zona: v.ZONA === null || v.ZONA === undefined ? null : String(v.ZONA).trim().slice(0, 60) || null,
      contacto: null,
    };

    // Contacto: solo dígitos; si no son 10 se descarta con advertencia.
    if (v.CONTACTO !== null && v.CONTACTO !== undefined) {
      const digits = String(v.CONTACTO).replace(/\D/g, '');
      if (digits.length === 10) valores.contacto = digits;
      else warn('CONTACTO', `Contacto "${v.CONTACTO}" no tiene 10 dígitos; se omitió`);
    }

    // Pediatra: obligatorio con medio Pediatra (§1.4 #7)
    const medio = valores.medioReferenciaId ? s.mediosById.get(valores.medioReferenciaId) : undefined;
    if (medio?.requierePediatra) {
      const n = text(v.PEDIATRA);
      let id = n ? idx.byCampo.get('pediatra')?.get(n) : undefined;
      if (!id && n) {
        const { nombreNorm } = splitDoctorName(n);
        id = idx.pediatrasPorNombre.get(nombreNorm);
      }
      if (id === ALIAS_DESCARTAR || !n) {
        valores.pediatraId = idx.pediatraNoRecuerda ?? null;
        warn(
          'PEDIATRA',
          n
            ? `Pediatra "${n}" inválido; se asignó "No recuerda"`
            : 'Pediatra omitido; se asignó "No recuerda"',
        );
      } else if (id) valores.pediatraId = id;
      else desconocidos.push({ campo: 'pediatra', valorNorm: n, original: String(v.PEDIATRA).trim() });
    }

    // Estudios (§7): indicadores + META, con la composición del paquete.
    const crudos = {
      cardio: num(v.CARDIO),
      audi: num(v.AUDI),
      visual: num(v.VISUAL),
      cadera: num(v.CADERA),
      meta: ['', '0'].includes(text(v.META)) ? null : text(v.META),
    };
    const marcados = new Set<string>();
    for (const [col, val] of [
      ['CARDIO', crudos.cardio],
      ['AUDI', crudos.audi],
      ['VISUAL', crudos.visual],
      ['CADERA', crudos.cadera],
    ] as const) {
      if (val > 0) for (const e of porColumna(col)) marcados.add(e.id);
    }
    if (crudos.meta) {
      const m = estudioPorCode.get(crudos.meta);
      if (m?.grupo === GRUPO_METABOLICO) marcados.add(m.id);
      else warn('META', `META "${String(v.META)}" no reconocido; se ignoró`);
    }

    const paquete = valores.paqueteId ? s.paquetesById.get(valores.paqueteId) : undefined;
    let estudios: FilaMapeada['estudios'] = [];
    if (paquete) {
      if (paquete.seleccionLibre) {
        let ids = [...marcados];
        if (!ids.length) {
          ids = estudiosDesdeTexto(text(v.PAQUETE))
            .map((c) => estudioPorCode.get(c)?.id)
            .filter((x): x is string => !!x);
          if (ids.length) warn('PAQUETE', 'Sin indicadores: estudios tomados del texto del paquete');
        }
        estudios = ids.map((estudioId) => ({ estudioId, estado: 'realizado' }));
      } else if (!marcados.size) {
        // §1.4 #5: registros sin estudios marcados → composición del paquete
        estudios = paquete.estudioIds.map((estudioId) => ({ estudioId, estado: 'realizado' }));
        warn('ESTUDIOS', 'Sin estudios marcados: se usó la composición del paquete');
      } else {
        const pendiente = sheet.conPendiente && num(v.PENDIENTE) > 0;
        const ids = new Set([...marcados, ...(pendiente ? paquete.estudioIds : [])]);
        estudios = [...ids].map((estudioId) => ({
          estudioId,
          estado: marcados.has(estudioId) ? 'realizado' : 'pendiente',
        }));
      }
      const metab = estudios.filter((e) => s.estudiosById.get(e.estudioId)?.grupo === GRUPO_METABOLICO);
      if (metab.length > 1) err('META', 'Más de un estudio metabólico');
      if (!estudios.length) err('ESTUDIOS', 'No se pudo determinar ningún estudio');
    }
    const order = new Map(s.estudios.map((e, i) => [e.id, i]));
    estudios.sort((a, b) => order.get(a.estudioId)! - order.get(b.estudioId)!);

    return {
      hoja: sheet.nombre.trim(),
      fila: raw.fila,
      folio,
      fecha: raw.fecha,
      ref: `${archivo}|${sheet.nombre.trim()}|${raw.fila}`,
      valores,
      estudios,
      crudos,
      problemas,
      desconocidos,
    };
  });
}

/** Mes predominante del archivo (para advertir fechas fuera de mes, §1.4 #3). */
export function mesPredominante(sheets: ParsedSheet[]): string | null {
  const counts = new Map<string, number>();
  for (const r of sheets.flatMap((s) => s.rows)) {
    if (!r.fecha) continue;
    const m = r.fecha.slice(0, 7);
    counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
