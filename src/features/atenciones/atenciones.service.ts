import { registrar } from '@/core/audit/bitacora';
import { assertCan } from '@/core/auth/actor';
import type { Db, SqlExecutor } from '@/core/db/adapter';
import { AppError, type FieldIssue } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { getAllSettings, writeSetting } from '@/core/settings/settings';
import { clock } from '@/core/utils/clock';
import { diffDays, monthOf, today } from '@/core/utils/dates';
import { newId } from '@/core/utils/ids';
import { parseOrThrow } from '@/core/validation/parse';
import type { CatalogoSistema } from '@/features/catalogos/catalogos.types';
import { GRUPO_METABOLICO } from '@/features/catalogos/catalogos.types';
import { itemByCode, loadCatalogSnapshot, type CatalogSnapshot } from '@/features/catalogos/snapshot';
import { atencionSchema, type AtencionData, type AtencionInput, type EstadoEstudio } from './atencion.schema';
import {
  COLUMN_MAP,
  findAtencion,
  findByFolio,
  maxFolio,
  type AtencionDetalle,
} from './atenciones.repository';

export interface ValidationOutcome {
  errors: FieldIssue[];
  warnings: FieldIssue[];
}

export interface GuardarOpciones {
  /** El usuario ya vio las advertencias y confirmó guardar. */
  confirmarAdvertencias?: boolean;
}

const CAMPOS_CATALOGO: [keyof AtencionData, CatalogoSistema, string][] = [
  ['generoId', 'genero', 'Género'],
  ['rangoEdadId', 'rango_edad_paciente', 'Edad del bebé'],
  ['madreRangoEdadId', 'rango_edad_padres', 'Edad de la madre'],
  ['madreEscolaridadId', 'escolaridad', 'Escolaridad de la madre'],
  ['padreRangoEdadId', 'rango_edad_padres', 'Edad del padre'],
  ['padreEscolaridadId', 'escolaridad', 'Escolaridad del padre'],
  ['institucionId', 'institucion', 'Institución'],
];

// ── Sugerencias para el formulario ─────────────────────────────────────────

/** Folio sugerido: el mayor entre el parámetro `folio.siguiente` y `máximo + 1` (§2.7). */
export async function sugerirFolio(db: Db): Promise<number> {
  const settings = await getAllSettings(db);
  return Math.max(Number(settings['folio.siguiente'] ?? 1) || 1, (await maxFolio(db)) + 1);
}

/**
 * Estudios que precarga un paquete (§5.1 paso 4). En bebés de menos de un
 * mes, visual y cadera se sugieren como pendientes (configurable).
 */
export function estudiosSugeridos(
  s: CatalogSnapshot,
  paqueteId: string,
  rangoEdadId: string | undefined,
  sugerirPendientes: boolean,
): { estudioId: string; estado: EstadoEstudio }[] {
  const paquete = s.paquetesById.get(paqueteId);
  if (!paquete) return [];
  const menorUnMes = rangoEdadId !== undefined && s.itemsById.get(rangoEdadId)?.code === 'LT1M';
  return paquete.estudioIds.map((estudioId) => {
    const code = s.estudiosById.get(estudioId)?.code;
    const diferible = code === 'VISUAL' || code === 'CADERA';
    return { estudioId, estado: sugerirPendientes && menorUnMes && diferible ? 'pendiente' : 'realizado' };
  });
}

// ── Validación (§5.2) ───────────────────────────────────────────────────────

/**
 * Reglas de negocio que requieren la BD. Devuelve errores (bloquean) y
 * advertencias (requieren confirmación). Al editar, se aceptan los valores
 * inactivos que el registro ya tenía.
 */
export async function validarReglas(
  db: Db,
  data: AtencionData,
  previo?: AtencionDetalle,
  snapshot?: CatalogSnapshot,
): Promise<ValidationOutcome> {
  const s = snapshot ?? (await loadCatalogSnapshot(db));
  const settings = await getAllSettings(db);
  const errors: FieldIssue[] = [];
  const warnings: FieldIssue[] = [];
  const err = (field: string, message: string) => errors.push({ field, message });
  const warn = (field: string, message: string) => warnings.push({ field, message });
  const conservado = (field: keyof AtencionData, id: string) =>
    previo !== undefined && (previo[field as keyof AtencionDetalle] as unknown) === id;

  // Folio único
  const dup = await findByFolio(db, data.folio);
  if (dup && dup.id !== previo?.id) {
    err(
      'folio',
      dup.deleted_at
        ? `El folio ${data.folio} pertenece a un registro eliminado`
        : `El folio ${data.folio} ya existe`,
    );
  }

  // Catálogos de sistema: existe, activo, no solo histórico y del catálogo correcto
  for (const [field, catalogo, nombre] of CAMPOS_CATALOGO) {
    const id = data[field] as string;
    const item = s.itemsById.get(id);
    if (!item || item.catalogo !== catalogo) err(field, `${nombre}: valor inválido`);
    else if ((!item.active || item.soloHistorico) && !conservado(field, id))
      err(field, `${nombre}: "${item.label}" no está disponible`);
  }

  // Paquete y medio
  const paquete = s.paquetesById.get(data.paqueteId);
  if (!paquete) err('paqueteId', 'Paquete inválido');
  else if ((!paquete.active || paquete.soloHistorico) && !conservado('paqueteId', data.paqueteId)) {
    err('paqueteId', `El paquete "${paquete.label}" no está disponible`);
  }
  const medio = s.mediosById.get(data.medioReferenciaId);
  if (!medio) err('medioReferenciaId', 'Medio de referencia inválido');
  else {
    if (!medio.active && !conservado('medioReferenciaId', data.medioReferenciaId)) {
      err('medioReferenciaId', `El medio "${medio.label}" no está disponible`);
    }
    if (medio.requierePediatra) {
      if (!data.pediatraId) err('pediatraId', 'Selecciona el pediatra (o "No recuerda")');
      else {
        const p = await db.get<{ active: number; fusionado_en: string | null }>(
          'SELECT active, fusionado_en FROM pediatras WHERE id = ?',
          [data.pediatraId],
        );
        if (!p) err('pediatraId', 'Pediatra inválido');
        else if ((!p.active || p.fusionado_en) && !conservado('pediatraId', data.pediatraId)) {
          err('pediatraId', 'El pediatra seleccionado ya no está activo');
        }
      }
    }
    if (medio.requiereTexto && !data.medioReferenciaOtro)
      err('medioReferenciaOtro', 'Escribe cómo se enteró');
  }

  // Estudios
  const ids = data.estudios.map((e) => e.estudioId);
  if (new Set(ids).size !== ids.length) err('estudios', 'Hay estudios repetidos');
  const estudios = ids.map((id) => s.estudiosById.get(id));
  if (estudios.some((e) => !e)) err('estudios', 'Estudio inválido');
  const previos = new Set(previo?.estudios.map((e) => e.estudioId));
  if (estudios.some((e) => e && !e.active && !previos.has(e.id)))
    err('estudios', 'Hay estudios que ya no están activos');
  if (estudios.filter((e) => e?.grupo === GRUPO_METABOLICO).length > 1) {
    err('estudios', 'Solo se permite un estudio metabólico (MB, MA o MAP)');
  }
  if (paquete && !paquete.seleccionLibre) {
    const esperados = new Set(paquete.estudioIds);
    const faltan = paquete.estudioIds
      .filter((id) => !ids.includes(id))
      .map((id) => s.estudiosById.get(id)?.label);
    const sobran = ids.filter((id) => !esperados.has(id)).map((id) => s.estudiosById.get(id)?.label);
    if (faltan.length || sobran.length) {
      const partes = [
        faltan.length ? `sin ${faltan.join(', ')}` : '',
        sobran.length ? `con ${sobran.join(', ')}` : '',
      ];
      warn('estudios', `${paquete.label} ${partes.filter(Boolean).join(' y ')}, ¿correcto?`);
    }
  }

  // Fecha
  const hoy = today();
  if (data.fecha > hoy) err('fecha', 'La fecha no puede ser futura');
  else if (!previo || previo.fecha !== data.fecha) {
    const maxDias = Number(settings['validacion.dias_antiguedad'] ?? 7);
    if (diffDays(data.fecha, hoy) > maxDias)
      warn('fecha', `La fecha tiene más de ${maxDias} días de antigüedad`);
    else if (monthOf(data.fecha) !== monthOf(hoy)) warn('fecha', 'La fecha es de un mes distinto al actual');
  }

  // Folio no consecutivo
  if (!previo) {
    const max = await maxFolio(db);
    const salto = Number(settings['validacion.salto_folio'] ?? 1);
    if (max > 0 && data.folio - max > salto) warn('folio', `El folio salta de ${max} a ${data.folio}`);
  }

  // Padre "No proporcionado" incompleto
  const ndEdad = itemByCode(s, 'rango_edad_padres', 'ND')?.id;
  const ndEsc = itemByCode(s, 'escolaridad', 'ND')?.id;
  if ((data.padreRangoEdadId === ndEdad) !== (data.padreEscolaridadId === ndEsc)) {
    warn('padreEscolaridadId', 'Datos del padre: solo uno de los dos está como "No proporcionado"');
  }

  return { errors, warnings };
}

async function validarOLanzar(db: Db, input: AtencionInput, opts: GuardarOpciones, previo?: AtencionDetalle) {
  const data = parseOrThrow(atencionSchema, input);
  const s = await loadCatalogSnapshot(db);
  // Sin pediatra ni texto "Otro" cuando el medio no los requiere.
  const medio = s.mediosById.get(data.medioReferenciaId);
  if (medio && !medio.requierePediatra) data.pediatraId = undefined;
  if (medio && !medio.requiereTexto) data.medioReferenciaOtro = undefined;

  const { errors, warnings } = await validarReglas(db, data, previo, s);
  if (errors.length) throw new AppError('VALIDATION', 'Revisa los campos marcados', errors);
  if (warnings.length && !opts.confirmarAdvertencias) {
    throw new AppError('CONFIRMATION_REQUIRED', 'Confirma las advertencias para guardar', warnings);
  }
  return data;
}

function toColumns(data: AtencionData): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = {};
  for (const [field, col] of Object.entries(COLUMN_MAP)) {
    out[col] = (data[field as keyof AtencionData] as string | number | undefined) ?? null;
  }
  return out;
}

async function escribirEstudios(
  tx: SqlExecutor,
  atencionId: string,
  estudios: AtencionData['estudios'],
  previo: AtencionDetalle | undefined,
  actorId: string,
) {
  const anteriores = new Map(previo?.estudios.map((e) => [e.estudioId, e]));
  await tx.run('DELETE FROM atencion_estudios WHERE atencion_id = ?', [atencionId]);
  for (const e of estudios) {
    const antes = anteriores.get(e.estudioId);
    // Un pendiente que pasa a realizado al editar se registra como completado hoy.
    let fecha = antes?.fechaRealizado ?? null;
    if (e.estado !== 'realizado') fecha = null;
    else if (antes?.estado === 'pendiente') fecha = today();
    await tx.run(
      'INSERT INTO atencion_estudios (atencion_id, estudio_id, estado, fecha_realizado, realizado_by) VALUES (?, ?, ?, ?, ?)',
      [atencionId, e.estudioId, e.estado, fecha, fecha ? actorId : null],
    );
  }
}

/** Mantiene `folio.siguiente` por delante del último folio usado. */
async function avanzarFolio(tx: SqlExecutor, ctx: ServiceContext, folio: number) {
  const settings = await getAllSettings(tx);
  if (folio + 1 > Number(settings['folio.siguiente'] ?? 0))
    await writeSetting(tx, ctx, 'folio.siguiente', String(folio + 1));
}

// ── Casos de uso ────────────────────────────────────────────────────────────

export async function getAtencion(db: Db, id: string): Promise<AtencionDetalle> {
  const a = await findAtencion(db, id);
  if (!a) throw new AppError('NOT_FOUND', 'Atención no encontrada');
  return a;
}

export async function crearAtencion(
  ctx: ServiceContext,
  input: AtencionInput,
  opts: GuardarOpciones = {},
): Promise<string> {
  assertCan(ctx.actor, 'atenciones.crear');
  const data = await validarOLanzar(ctx.db, input, opts);
  const id = newId();
  const now = clock.nowIso();
  await ctx.db.transaction(async (tx) => {
    const cols = {
      id,
      ...toColumns(data),
      origen: 'captura',
      device_id: ctx.actor.deviceId,
      created_at: now,
      created_by: ctx.actor.id,
      updated_at: now,
      updated_by: ctx.actor.id,
    };
    await tx.run(
      `INSERT INTO atenciones (${Object.keys(cols).join(', ')}) VALUES (${Object.keys(cols)
        .map(() => '?')
        .join(', ')})`,
      Object.values(cols),
    );
    await escribirEstudios(tx, id, data.estudios, undefined, ctx.actor.id);
    await avanzarFolio(tx, ctx, data.folio);
    await registrar(tx, ctx.actor, {
      accion: 'crear',
      entidad: 'atencion',
      entidadId: id,
      despues: { folio: data.folio, fecha: data.fecha },
    });
  });
  return id;
}

export async function actualizarAtencion(
  ctx: ServiceContext,
  id: string,
  input: AtencionInput,
  opts: GuardarOpciones = {},
): Promise<void> {
  assertCan(ctx.actor, 'atenciones.editar');
  const previo = await getAtencion(ctx.db, id);
  if (previo.deletedAt) throw new AppError('VALIDATION', 'La atención está eliminada');
  const data = await validarOLanzar(ctx.db, input, opts, previo);
  await ctx.db.transaction(async (tx) => {
    const cols = toColumns(data);
    await tx.run(
      `UPDATE atenciones SET ${Object.keys(cols)
        .map((c) => `${c} = ?`)
        .join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`,
      [...Object.values(cols), clock.nowIso(), ctx.actor.id, id],
    );
    await escribirEstudios(tx, id, data.estudios, previo, ctx.actor.id);
    await avanzarFolio(tx, ctx, data.folio);
    const despues = (await findAtencion(tx, id))!;
    const snap = (a: AtencionDetalle) => {
      const { estudios, updatedAt: _u, createdAt: _c, ...rest } = a;
      return { ...rest, estudios: estudios.map((e) => `${e.code}:${e.estado}`).join(',') };
    };
    await registrar(tx, ctx.actor, {
      accion: 'editar',
      entidad: 'atencion',
      entidadId: id,
      antes: snap(previo),
      despues: snap(despues),
    });
  });
}

/** Borrado lógico (§5.4). Se puede deshacer con `restaurarAtencion`. */
export async function eliminarAtencion(ctx: ServiceContext, id: string, motivo?: string): Promise<void> {
  assertCan(ctx.actor, 'atenciones.eliminar');
  const a = await getAtencion(ctx.db, id);
  if (a.deletedAt) return;
  await ctx.db.transaction(async (tx) => {
    const now = clock.nowIso();
    await tx.run(
      'UPDATE atenciones SET deleted_at = ?, deleted_by = ?, updated_at = ?, updated_by = ? WHERE id = ?',
      [now, ctx.actor.id, now, ctx.actor.id, id],
    );
    await registrar(tx, ctx.actor, {
      accion: 'eliminar',
      entidad: 'atencion',
      entidadId: id,
      antes: { folio: a.folio, fecha: a.fecha },
      motivo,
    });
  });
}

export async function restaurarAtencion(ctx: ServiceContext, id: string): Promise<void> {
  assertCan(ctx.actor, 'atenciones.eliminar');
  const a = await getAtencion(ctx.db, id);
  if (!a.deletedAt) return;
  await ctx.db.transaction(async (tx) => {
    await tx.run(
      'UPDATE atenciones SET deleted_at = NULL, deleted_by = NULL, updated_at = ?, updated_by = ? WHERE id = ?',
      [clock.nowIso(), ctx.actor.id, id],
    );
    await registrar(tx, ctx.actor, { accion: 'restaurar_registro', entidad: 'atencion', entidadId: id });
  });
}

/** Convierte una atención guardada en la entrada del formulario (para editar o repetir datos). */
export function toInput(a: AtencionDetalle): AtencionInput {
  return {
    folio: a.folio,
    fecha: a.fecha,
    generoId: a.generoId,
    rangoEdadId: a.rangoEdadId,
    madreRangoEdadId: a.madreRangoEdadId,
    madreEscolaridadId: a.madreEscolaridadId,
    padreRangoEdadId: a.padreRangoEdadId,
    padreEscolaridadId: a.padreEscolaridadId,
    institucionId: a.institucionId,
    paqueteId: a.paqueteId,
    estudios: a.estudios.map((e) => ({ estudioId: e.estudioId, estado: e.estado })),
    medioReferenciaId: a.medioReferenciaId,
    pediatraId: a.pediatraId ?? undefined,
    medioReferenciaOtro: a.medioReferenciaOtro ?? undefined,
    zona: a.zona ?? undefined,
    contacto: a.contacto ?? undefined,
    notas: a.notas ?? undefined,
  };
}
