import { z } from 'zod';
import { registrar, type EntidadBitacora } from '@/core/audit/bitacora';
import { assertCan } from '@/core/auth/actor';
import type { Db, SqlValue } from '@/core/db/adapter';
import { AppError } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { clock } from '@/core/utils/clock';
import { newId } from '@/core/utils/ids';
import { normalizeText } from '@/core/utils/normalize';
import { parseOrThrow } from '@/core/validation/parse';
import {
  GRUPO_METABOLICO,
  type Estudio,
  type Impacto,
  type MedioReferencia,
  type Paquete,
} from './catalogos.types';

/**
 * Catálogos de operación (§2.5): paquetes, estudios y medios de referencia.
 * Edición libre con permiso `catalogos.editar`; el código es inmutable;
 * desactivar en lugar de borrar; borrar solo si nunca se usó (§9.7).
 */
type Tabla = 'paquetes' | 'estudios' | 'medios_referencia';

interface TablaDef {
  entidad: EntidadBitacora;
  aliasCampo: string;
  /** Consulta de uso: devuelve n, desde, hasta para el id. */
  usoSql: string;
}

const TABLAS: Record<Tabla, TablaDef> = {
  paquetes: {
    entidad: 'paquete',
    aliasCampo: 'paquete',
    usoSql:
      'SELECT COUNT(*) AS n, MIN(fecha) AS desde, MAX(fecha) AS hasta FROM atenciones WHERE paquete_id = ?',
  },
  medios_referencia: {
    entidad: 'medio_referencia',
    aliasCampo: 'medio',
    usoSql:
      'SELECT COUNT(*) AS n, MIN(fecha) AS desde, MAX(fecha) AS hasta FROM atenciones WHERE medio_referencia_id = ?',
  },
  estudios: {
    entidad: 'estudio',
    aliasCampo: 'estudio',
    usoSql: `SELECT COUNT(*) AS n, MIN(a.fecha) AS desde, MAX(a.fecha) AS hasta
               FROM atencion_estudios ae JOIN atenciones a ON a.id = ae.atencion_id WHERE ae.estudio_id = ?`,
  },
};

const codeSchema = z
  .string()
  .trim()
  .min(1, 'Obligatorio')
  .max(20)
  .regex(/^[A-Z0-9_]+$/, 'Solo mayúsculas, números y guion bajo');
const labelSchema = z.string().trim().min(1, 'Obligatorio').max(80);
const optText = z.string().trim().max(80).nullable().optional();

// ── Lecturas ────────────────────────────────────────────────────────────────

export async function listEstudios(db: Db): Promise<Estudio[]> {
  const rows = await db.all<{
    id: string;
    code: string;
    label: string;
    grupo: string | null;
    excel_col: string;
    sort_order: number;
    active: number;
  }>('SELECT id, code, label, grupo, excel_col, sort_order, active FROM estudios ORDER BY sort_order, label');
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    label: r.label,
    grupo: r.grupo,
    excelCol: r.excel_col,
    sortOrder: r.sort_order,
    active: r.active === 1,
  }));
}

export async function listPaquetes(db: Db): Promise<Paquete[]> {
  const rows = await db.all<{
    id: string;
    code: string;
    label: string;
    export_label: string | null;
    seleccion_libre: number;
    sort_order: number;
    active: number;
    solo_historico: number;
  }>(
    'SELECT id, code, label, export_label, seleccion_libre, sort_order, active, solo_historico FROM paquetes ORDER BY sort_order, label',
  );
  const comp = await db.all<{ paquete_id: string; estudio_id: string }>(
    `SELECT pe.paquete_id, pe.estudio_id FROM paquete_estudios pe JOIN estudios e ON e.id = pe.estudio_id
     ORDER BY e.sort_order`,
  );
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    label: r.label,
    exportLabel: r.export_label,
    seleccionLibre: r.seleccion_libre === 1,
    sortOrder: r.sort_order,
    active: r.active === 1,
    soloHistorico: r.solo_historico === 1,
    estudioIds: comp.filter((c) => c.paquete_id === r.id).map((c) => c.estudio_id),
  }));
}

export async function listMedios(db: Db): Promise<MedioReferencia[]> {
  const rows = await db.all<{
    id: string;
    code: string;
    label: string;
    export_label: string | null;
    requiere_pediatra: number;
    requiere_texto: number;
    sort_order: number;
    active: number;
  }>(
    `SELECT id, code, label, export_label, requiere_pediatra, requiere_texto, sort_order, active
       FROM medios_referencia ORDER BY sort_order, label`,
  );
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    label: r.label,
    exportLabel: r.export_label,
    requierePediatra: r.requiere_pediatra === 1,
    requiereTexto: r.requiere_texto === 1,
    sortOrder: r.sort_order,
    active: r.active === 1,
  }));
}

export async function impacto(db: Db, tabla: Tabla, id: string): Promise<Impacto> {
  const r = await db.get<{ n: number; desde: string | null; hasta: string | null }>(TABLAS[tabla].usoSql, [
    id,
  ]);
  return { atenciones: r?.n ?? 0, desde: r?.desde ?? null, hasta: r?.hasta ?? null };
}

// ── Operaciones genéricas ───────────────────────────────────────────────────

async function rowSnapshot(db: Db, tabla: Tabla, id: string): Promise<Record<string, SqlValue>> {
  const row = await db.get<Record<string, SqlValue>>(`SELECT * FROM ${tabla} WHERE id = ?`, [id]);
  if (!row) throw new AppError('NOT_FOUND', 'Elemento no encontrado');
  return row;
}

async function assertCodigoLibre(db: Db, tabla: Tabla, code: string) {
  if (await db.get(`SELECT 1 FROM ${tabla} WHERE code = ?`, [code])) {
    throw new AppError('CONFLICT', `Ya existe el código ${code}`, [{ field: 'code', message: 'Duplicado' }]);
  }
}

async function nextOrder(db: Db, tabla: Tabla): Promise<number> {
  return ((await db.get<{ m: number | null }>(`SELECT MAX(sort_order) AS m FROM ${tabla}`))?.m ?? 0) + 1;
}

/** Actualiza columnas permitidas y deja bitácora con el diff. */
async function updateRow(
  ctx: ServiceContext,
  tabla: Tabla,
  id: string,
  values: Record<string, SqlValue | undefined>,
) {
  const entries = Object.entries(values).filter(([, v]) => v !== undefined) as [string, SqlValue][];
  return ctx.db.transaction(async (tx) => {
    const antes = await rowSnapshot(tx, tabla, id);
    if (entries.length) {
      await tx.run(
        `UPDATE ${tabla} SET ${entries.map(([k]) => `${k} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`,
        [...entries.map(([, v]) => v), clock.nowIso(), ctx.actor.id, id],
      );
    }
    const despues = await rowSnapshot(tx, tabla, id);
    await registrar(tx, ctx.actor, {
      accion: 'editar',
      entidad: TABLAS[tabla].entidad,
      entidadId: id,
      antes,
      despues,
    });
  });
}

export async function setActivo(ctx: ServiceContext, tabla: Tabla, id: string, active: boolean) {
  assertCan(ctx.actor, 'catalogos.editar');
  const row = await rowSnapshot(ctx.db, tabla, id);
  if (!active && tabla === 'medios_referencia' && row.code === 'OTRO') {
    throw new AppError('PROTECTED', 'El medio "Otro" es de sistema y no se puede desactivar');
  }
  if (!active) {
    const r = await ctx.db.get<{ n: number }>(
      `SELECT COUNT(*) AS n FROM ${tabla} WHERE active = 1 AND id <> ?`,
      [id],
    );
    if (!r?.n) throw new AppError('PROTECTED', 'Debe quedar al menos un valor activo');
  }
  await ctx.db.transaction(async (tx) => {
    await tx.run(`UPDATE ${tabla} SET active = ?, updated_at = ?, updated_by = ? WHERE id = ?`, [
      active ? 1 : 0,
      clock.nowIso(),
      ctx.actor.id,
      id,
    ]);
    await registrar(tx, ctx.actor, {
      accion: active ? 'activar' : 'desactivar',
      entidad: TABLAS[tabla].entidad,
      entidadId: id,
    });
  });
}

export async function reordenar(ctx: ServiceContext, tabla: Tabla, idsEnOrden: string[]) {
  assertCan(ctx.actor, 'catalogos.editar');
  const all = await ctx.db.all<{ id: string }>(`SELECT id FROM ${tabla}`);
  const set = new Set(all.map((r) => r.id));
  if (idsEnOrden.length !== set.size || !idsEnOrden.every((i) => set.has(i))) {
    throw new AppError('VALIDATION', 'El nuevo orden debe incluir todos los valores');
  }
  await ctx.db.transaction(async (tx) => {
    const now = clock.nowIso();
    for (const [i, id] of idsEnOrden.entries()) {
      await tx.run(`UPDATE ${tabla} SET sort_order = ?, updated_at = ?, updated_by = ? WHERE id = ?`, [
        i + 1,
        now,
        ctx.actor.id,
        id,
      ]);
    }
    await registrar(tx, ctx.actor, {
      accion: 'editar',
      entidad: TABLAS[tabla].entidad,
      despues: { orden: idsEnOrden },
    });
  });
}

export async function borrar(ctx: ServiceContext, tabla: Tabla, id: string) {
  assertCan(ctx.actor, 'catalogos.editar');
  const antes = await rowSnapshot(ctx.db, tabla, id);
  const uso = await impacto(ctx.db, tabla, id);
  if (uso.atenciones > 0) {
    throw new AppError('IN_USE', `Se usa en ${uso.atenciones} atenciones; desactívalo en lugar de borrarlo`);
  }
  if (
    tabla === 'estudios' &&
    (await ctx.db.get('SELECT 1 FROM paquete_estudios WHERE estudio_id = ?', [id]))
  ) {
    throw new AppError('IN_USE', 'El estudio forma parte de un paquete; quítalo de la composición primero');
  }
  await ctx.db.transaction(async (tx) => {
    if (tabla === 'paquetes') await tx.run('DELETE FROM paquete_estudios WHERE paquete_id = ?', [id]);
    await tx.run('DELETE FROM import_aliases WHERE valor_id = ?', [id]);
    await tx.run(`DELETE FROM ${tabla} WHERE id = ?`, [id]);
    await registrar(tx, ctx.actor, {
      accion: 'borrar',
      entidad: TABLAS[tabla].entidad,
      entidadId: id,
      antes,
    });
  });
}

async function insertRow(
  ctx: ServiceContext,
  tabla: Tabla,
  values: Record<string, SqlValue>,
  label: string,
  after?: (tx: Db, id: string) => Promise<void>,
) {
  const id = newId();
  const now = clock.nowIso();
  const cols = {
    id,
    ...values,
    created_at: now,
    created_by: ctx.actor.id,
    updated_at: now,
    updated_by: ctx.actor.id,
  };
  await ctx.db.transaction(async (tx) => {
    await assertCodigoLibre(tx, tabla, String(values.code));
    await tx.run(
      `INSERT INTO ${tabla} (${Object.keys(cols).join(', ')}, sort_order) VALUES (${Object.keys(cols)
        .map(() => '?')
        .join(', ')}, ?)`,
      [...Object.values(cols), await nextOrder(tx, tabla)],
    );
    await tx.run('INSERT OR IGNORE INTO import_aliases (campo, alias_norm, valor_id) VALUES (?, ?, ?)', [
      TABLAS[tabla].aliasCampo,
      normalizeText(label),
      id,
    ]);
    await after?.(tx, id);
    await registrar(tx, ctx.actor, {
      accion: 'crear',
      entidad: TABLAS[tabla].entidad,
      entidadId: id,
      despues: cols,
    });
  });
  return id;
}

// ── Estudios ────────────────────────────────────────────────────────────────

export const estudioSchema = z.object({
  code: codeSchema,
  label: labelSchema,
  grupo: z.string().trim().max(20).nullable().optional(),
  excelCol: z.string().trim().min(1).max(20),
});

export async function crearEstudio(ctx: ServiceContext, input: z.input<typeof estudioSchema>) {
  assertCan(ctx.actor, 'catalogos.editar');
  const d = parseOrThrow(estudioSchema, input);
  return insertRow(
    ctx,
    'estudios',
    { code: d.code, label: d.label, grupo: d.grupo || null, excel_col: d.excelCol, active: 1 },
    d.label,
  );
}

export const estudioPatchSchema = estudioSchema.omit({ code: true }).partial();

export async function actualizarEstudio(
  ctx: ServiceContext,
  id: string,
  patch: z.input<typeof estudioPatchSchema>,
) {
  assertCan(ctx.actor, 'catalogos.editar');
  const d = parseOrThrow(estudioPatchSchema, patch);
  await updateRow(ctx, 'estudios', id, {
    label: d.label,
    grupo: d.grupo === undefined ? undefined : d.grupo || null,
    excel_col: d.excelCol,
  });
}

// ── Medios de referencia ────────────────────────────────────────────────────

export const medioSchema = z.object({
  code: codeSchema,
  label: labelSchema,
  exportLabel: optText,
  requierePediatra: z.boolean().default(false),
  requiereTexto: z.boolean().default(false),
});

export async function crearMedio(ctx: ServiceContext, input: z.input<typeof medioSchema>) {
  assertCan(ctx.actor, 'catalogos.editar');
  const d = parseOrThrow(medioSchema, input);
  return insertRow(
    ctx,
    'medios_referencia',
    {
      code: d.code,
      label: d.label,
      export_label: d.exportLabel || normalizeText(d.label),
      requiere_pediatra: d.requierePediatra ? 1 : 0,
      requiere_texto: d.requiereTexto ? 1 : 0,
      active: 1,
    },
    d.label,
  );
}

export const medioPatchSchema = medioSchema.omit({ code: true }).partial();

export async function actualizarMedio(
  ctx: ServiceContext,
  id: string,
  patch: z.input<typeof medioPatchSchema>,
) {
  assertCan(ctx.actor, 'catalogos.editar');
  const d = parseOrThrow(medioPatchSchema, patch);
  const bool = (v: boolean | undefined) => (v === undefined ? undefined : v ? 1 : 0);
  await updateRow(ctx, 'medios_referencia', id, {
    label: d.label,
    export_label: d.exportLabel === undefined ? undefined : d.exportLabel || null,
    requiere_pediatra: bool(patch.requierePediatra),
    requiere_texto: bool(patch.requiereTexto),
  });
}

// ── Paquetes ────────────────────────────────────────────────────────────────

export const paqueteSchema = z.object({
  code: codeSchema,
  label: labelSchema,
  exportLabel: optText,
  seleccionLibre: z.boolean().default(false),
  estudioIds: z.array(z.string()).default([]),
});

async function validarComposicion(db: Db, seleccionLibre: boolean, estudioIds: string[]) {
  if (seleccionLibre) {
    if (estudioIds.length)
      throw new AppError('VALIDATION', 'Un paquete de selección libre no tiene composición fija');
    return;
  }
  if (!estudioIds.length) {
    throw new AppError('VALIDATION', 'El paquete debe incluir al menos un estudio', [
      { field: 'estudioIds', message: 'Selecciona al menos un estudio' },
    ]);
  }
  const estudios = (await listEstudios(db)).filter((e) => estudioIds.includes(e.id));
  if (estudios.length !== new Set(estudioIds).size) throw new AppError('VALIDATION', 'Estudio desconocido');
  if (estudios.filter((e) => e.grupo === GRUPO_METABOLICO).length > 1) {
    throw new AppError('VALIDATION', 'Solo puede incluir un estudio metabólico', [
      { field: 'estudioIds', message: 'Metabólicos excluyentes' },
    ]);
  }
}

export async function crearPaquete(ctx: ServiceContext, input: z.input<typeof paqueteSchema>) {
  assertCan(ctx.actor, 'catalogos.editar');
  const d = parseOrThrow(paqueteSchema, input);
  await validarComposicion(ctx.db, d.seleccionLibre, d.estudioIds);
  return insertRow(
    ctx,
    'paquetes',
    {
      code: d.code,
      label: d.label,
      export_label: d.exportLabel || (d.seleccionLibre ? null : normalizeText(d.label)),
      seleccion_libre: d.seleccionLibre ? 1 : 0,
      active: 1,
    },
    d.label,
    async (tx, id) => {
      for (const e of d.estudioIds) {
        await tx.run('INSERT INTO paquete_estudios (paquete_id, estudio_id) VALUES (?, ?)', [id, e]);
      }
    },
  );
}

export const paquetePatchSchema = z.object({
  label: labelSchema.optional(),
  exportLabel: optText,
  soloHistorico: z.boolean().optional(),
});

export async function actualizarPaquete(
  ctx: ServiceContext,
  id: string,
  patch: z.input<typeof paquetePatchSchema>,
) {
  assertCan(ctx.actor, 'catalogos.editar');
  const d = parseOrThrow(paquetePatchSchema, patch);
  await updateRow(ctx, 'paquetes', id, {
    label: d.label,
    export_label: d.exportLabel === undefined ? undefined : d.exportLabel || null,
    solo_historico: d.soloHistorico === undefined ? undefined : d.soloHistorico ? 1 : 0,
  });
}

/**
 * Cambia la composición. No altera atenciones previas: cada atención guarda
 * sus propios estudios (§2.5).
 */
export async function setComposicion(ctx: ServiceContext, paqueteId: string, estudioIds: string[]) {
  assertCan(ctx.actor, 'catalogos.editar');
  const paquete = (await listPaquetes(ctx.db)).find((p) => p.id === paqueteId);
  if (!paquete) throw new AppError('NOT_FOUND', 'Paquete no encontrado');
  await validarComposicion(ctx.db, paquete.seleccionLibre, estudioIds);
  await ctx.db.transaction(async (tx) => {
    await tx.run('DELETE FROM paquete_estudios WHERE paquete_id = ?', [paqueteId]);
    for (const e of estudioIds) {
      await tx.run('INSERT INTO paquete_estudios (paquete_id, estudio_id) VALUES (?, ?)', [paqueteId, e]);
    }
    await tx.run('UPDATE paquetes SET updated_at = ?, updated_by = ? WHERE id = ?', [
      clock.nowIso(),
      ctx.actor.id,
      paqueteId,
    ]);
    await registrar(tx, ctx.actor, {
      accion: 'editar',
      entidad: 'paquete',
      entidadId: paqueteId,
      antes: { estudioIds: paquete.estudioIds },
      despues: { estudioIds },
    });
  });
}
