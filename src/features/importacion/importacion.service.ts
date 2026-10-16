import { registrar } from '@/core/audit/bitacora';
import { assertCan } from '@/core/auth/actor';
import type { Db, SqlExecutor } from '@/core/db/adapter';
import { AppError } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { getAllSettings, writeSetting } from '@/core/settings/settings';
import { clock } from '@/core/utils/clock';
import { newId } from '@/core/utils/ids';
import { loadCatalogSnapshot } from '@/features/catalogos/snapshot';
import { crearPediatra, type Titulo } from '@/features/pediatras/pediatras.service';
import { loadAliasIndex, mapSheet, mesPredominante, type CampoAlias, type FilaMapeada } from './mapper';
import { parseWorkbook, type RawRow } from './parser';

export interface DesconocidoAgrupado {
  campo: CampoAlias;
  valorNorm: string;
  original: string;
  veces: number;
}

export interface Analisis {
  archivo: string;
  hojas: { nombre: string; filas: number; formato: 20 | 23 }[];
  ignoradas: string[];
  filas: FilaMapeada[];
  incompletas: { hoja: string; fila: number; folio: string | null }[];
  desconocidos: DesconocidoAgrupado[];
  /** Folios que ya existen en la base. */
  existentes: Set<number>;
  resumen: {
    validas: number;
    conAdvertencias: number;
    conErrores: number;
    pendientesDeResolver: number;
    existentes: number;
  };
}

/** Estado de una fila para el asistente: lista para importar, con advertencias, bloqueada. */
export function estadoFila(f: FilaMapeada): 'error' | 'desconocido' | 'advertencia' | 'ok' {
  if (f.problemas.some((p) => p.nivel === 'error')) return 'error';
  if (f.desconocidos.length) return 'desconocido';
  if (f.problemas.length) return 'advertencia';
  return 'ok';
}

const folioOf = (r: RawRow) =>
  r.values.FOLIO === null || r.values.FOLIO === undefined ? null : String(r.values.FOLIO);

/** Paso 2 y 3 del asistente (§7): detecta, normaliza y valida sin escribir nada. */
export async function analizarArchivo(
  db: Db,
  data: ArrayBuffer | Uint8Array,
  archivo: string,
): Promise<Analisis> {
  let wb;
  try {
    wb = parseWorkbook(data, archivo);
  } catch {
    throw new AppError('IMPORT', 'No se pudo leer el archivo. ¿Es un Excel (.xlsx)?');
  }
  if (!wb.hojas.length)
    throw new AppError('IMPORT', 'El archivo no tiene hojas con encabezados FECHA y FOLIO');

  const [s, idx] = await Promise.all([loadCatalogSnapshot(db), loadAliasIndex(db)]);
  const mes = mesPredominante(wb.hojas);
  const filas = wb.hojas.flatMap((h) => mapSheet(h, archivo, s, idx, mes));

  // Folio duplicado dentro del mismo archivo (§1.4 #4 aplica al NUMERO; el folio debe ser único).
  const vistos = new Map<number, FilaMapeada>();
  for (const f of filas) {
    if (!f.folio) continue;
    const prev = vistos.get(f.folio);
    if (prev) {
      f.problemas.push({
        nivel: 'error',
        campo: 'FOLIO',
        mensaje: `Folio repetido (también en ${prev.hoja} fila ${prev.fila})`,
      });
    } else vistos.set(f.folio, f);
  }

  const folios = [...vistos.keys()];
  const existentes = new Set<number>();
  for (let i = 0; i < folios.length; i += 500) {
    const chunk = folios.slice(i, i + 500);
    const rows = await db.all<{ folio: number }>(
      `SELECT folio FROM atenciones WHERE folio IN (${chunk.map(() => '?').join(',')})`,
      chunk,
    );
    rows.forEach((r) => existentes.add(r.folio));
  }

  const grupos = new Map<string, DesconocidoAgrupado>();
  for (const d of filas.flatMap((f) => f.desconocidos)) {
    const k = `${d.campo}|${d.valorNorm}`;
    const g = grupos.get(k) ?? { ...d, veces: 0 };
    g.veces++;
    grupos.set(k, g);
  }

  const estados = filas.map(estadoFila);
  return {
    archivo,
    hojas: wb.hojas.map((h) => ({
      nombre: h.nombre.trim(),
      filas: h.rows.length,
      formato: h.conPendiente ? 23 : 20,
    })),
    ignoradas: wb.ignoradas,
    filas,
    incompletas: wb.hojas.flatMap((h) =>
      h.incompletas.map((r) => ({ hoja: h.nombre.trim(), fila: r.fila, folio: folioOf(r) })),
    ),
    desconocidos: [...grupos.values()].sort((a, b) => a.campo.localeCompare(b.campo) || b.veces - a.veces),
    existentes,
    resumen: {
      validas: estados.filter((e) => e === 'ok' || e === 'advertencia').length,
      conAdvertencias: estados.filter((e) => e === 'advertencia').length,
      conErrores: estados.filter((e) => e === 'error').length,
      pendientesDeResolver: estados.filter((e) => e === 'desconocido').length,
      existentes: existentes.size,
    },
  };
}

/**
 * Asigna un valor desconocido a un elemento existente. Se guarda como alias
 * y no se vuelve a preguntar (§7, paso 3).
 */
export async function asignarAlias(
  ctx: ServiceContext,
  campo: CampoAlias,
  valorNorm: string,
  valorId: string,
) {
  assertCan(ctx.actor, 'importacion.ejecutar');
  await ctx.db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO import_aliases (campo, alias_norm, valor_id) VALUES (?, ?, ?)
       ON CONFLICT(campo, alias_norm) DO UPDATE SET valor_id = excluded.valor_id`,
      [campo, valorNorm, valorId],
    );
    await registrar(tx, ctx.actor, {
      accion: 'crear',
      entidad: 'import_alias',
      entidadId: `${campo}:${valorNorm}`,
      despues: { valorId },
    });
  });
}

/** Crea un pediatra nuevo a partir de un texto desconocido y registra el alias. */
export async function crearPediatraDesdeAlias(
  ctx: ServiceContext,
  valorNorm: string,
  titulo: Titulo,
  nombre: string,
) {
  const r = await crearPediatra(ctx, { titulo, nombre }, true);
  if (r.status !== 'creado') throw new AppError('IMPORT', 'No se pudo crear el pediatra');
  await asignarAlias(ctx, 'pediatra', valorNorm, r.pediatra.id);
  return r.pediatra.id;
}

export interface ResultadoImportacion {
  insertados: number;
  actualizados: number;
  omitidos: number;
  rechazados: number;
}

export interface ImportarOpciones {
  /** Qué hacer con folios que ya existen: omitir (idempotente) o actualizar. */
  existentes: 'omitir' | 'actualizar';
  /** Se ejecuta antes de escribir (respaldo automático, §7 paso 4). */
  antes?: () => Promise<void>;
}

async function escribirFila(
  tx: SqlExecutor,
  ctx: ServiceContext,
  f: FilaMapeada,
  existingId: string | null,
  now: string,
) {
  const v = f.valores;
  const cols: Record<string, string | number | null> = {
    folio: f.folio,
    fecha: f.fecha,
    genero_id: v.generoId!,
    rango_edad_id: v.rangoEdadId!,
    madre_rango_edad_id: v.madreRangoEdadId!,
    madre_escolaridad_id: v.madreEscolaridadId!,
    padre_rango_edad_id: v.padreRangoEdadId!,
    padre_escolaridad_id: v.padreEscolaridadId!,
    institucion_id: v.institucionId!,
    paquete_id: v.paqueteId!,
    medio_referencia_id: v.medioReferenciaId!,
    pediatra_id: v.pediatraId ?? null,
    zona: v.zona ?? null,
    contacto: v.contacto ?? null,
    origen_ref: f.ref,
  };
  let id = existingId;
  if (id) {
    await tx.run(
      `UPDATE atenciones SET ${Object.keys(cols)
        .map((c) => `${c} = ?`)
        .join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`,
      [...Object.values(cols), now, ctx.actor.id, id],
    );
    await tx.run('DELETE FROM atencion_estudios WHERE atencion_id = ?', [id]);
  } else {
    id = newId();
    const all = {
      id,
      ...cols,
      origen: 'importacion',
      device_id: ctx.actor.deviceId,
      created_at: now,
      created_by: ctx.actor.id,
      updated_at: now,
      updated_by: ctx.actor.id,
    };
    await tx.run(
      `INSERT INTO atenciones (${Object.keys(all).join(', ')}) VALUES (${Object.keys(all)
        .map(() => '?')
        .join(', ')})`,
      Object.values(all),
    );
  }
  for (const e of f.estudios) {
    await tx.run('INSERT INTO atencion_estudios (atencion_id, estudio_id, estado) VALUES (?, ?, ?)', [
      id,
      e.estudioId,
      e.estado,
    ]);
  }
}

/**
 * Paso 4 (§7): importa en una sola transacción las filas sin errores ni
 * valores por resolver. Reimportar el mismo archivo no duplica: el folio es
 * único. Las atenciones capturadas en la app nunca se sobrescriben.
 */
export async function importar(
  ctx: ServiceContext,
  a: Analisis,
  opts: ImportarOpciones,
): Promise<ResultadoImportacion> {
  assertCan(ctx.actor, 'importacion.ejecutar');
  const listas = a.filas.filter((f) => {
    const e = estadoFila(f);
    return e === 'ok' || e === 'advertencia';
  });
  if (!listas.length) throw new AppError('IMPORT', 'No hay filas listas para importar');
  await opts.antes?.();

  return ctx.db.transaction(async (tx) => {
    const now = clock.nowIso();
    const r: ResultadoImportacion = {
      insertados: 0,
      actualizados: 0,
      omitidos: 0,
      rechazados: a.filas.length - listas.length,
    };
    for (const f of listas) {
      const prev = await tx.get<{ id: string; origen: string }>(
        'SELECT id, origen FROM atenciones WHERE folio = ?',
        [f.folio],
      );
      if (prev && (opts.existentes === 'omitir' || prev.origen !== 'importacion')) {
        r.omitidos++;
        continue;
      }
      await escribirFila(tx, ctx, f, prev?.id ?? null, now);
      if (prev) r.actualizados++;
      else r.insertados++;
    }
    // Mantiene folio.siguiente por delante del mayor folio importado.
    const max = (await tx.get<{ m: number | null }>('SELECT MAX(folio) AS m FROM atenciones'))?.m ?? 0;
    const settings = await getAllSettings(tx);
    if (max + 1 > Number(settings['folio.siguiente'] ?? 0))
      await writeSetting(tx, ctx, 'folio.siguiente', String(max + 1));
    await registrar(tx, ctx.actor, {
      accion: 'importar',
      entidad: 'atencion',
      entidadId: a.archivo,
      despues: { ...r, archivo: a.archivo },
    });
    return r;
  });
}
