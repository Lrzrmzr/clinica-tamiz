import { z } from 'zod';
import { registrar } from '@/core/audit/bitacora';
import { assertCan } from '@/core/auth/actor';
import type { Db } from '@/core/db/adapter';
import { AppError } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { clock } from '@/core/utils/clock';
import { newId } from '@/core/utils/ids';
import { normalizePersonName, normalizeText } from '@/core/utils/normalize';
import { nameSimilarity } from '@/core/utils/similarity';
import { parseOrThrow } from '@/core/validation/parse';

export type Titulo = 'Dr' | 'Dra';
export type Especial = 'NO_RECUERDA' | 'CLINICA';

export interface Pediatra {
  id: string;
  titulo: Titulo | null;
  nombre: string;
  especial: Especial | null;
  telefono: string | null;
  notas: string | null;
  active: boolean;
  fusionadoEn: string | null;
}

export interface PediatraConUso extends Pediatra {
  atenciones: number;
}

export interface Sugerencia {
  pediatra: Pediatra;
  score: number;
}

/** Umbral a partir del cual se sugiere "¿quisiste decir…?" (§2.6). */
export const UMBRAL_SIMILAR = 0.8;

interface Row {
  id: string;
  titulo: Titulo | null;
  nombre: string;
  nombre_norm: string;
  especial: Especial | null;
  telefono: string | null;
  notas: string | null;
  active: number;
  fusionado_en: string | null;
}

const COLS = 'id, titulo, nombre, nombre_norm, especial, telefono, notas, active, fusionado_en';

const toPediatra = (r: Row): Pediatra => ({
  id: r.id,
  titulo: r.titulo,
  nombre: r.nombre,
  especial: r.especial,
  telefono: r.telefono,
  notas: r.notas,
  active: r.active === 1,
  fusionadoEn: r.fusionado_en,
});

/** "Dra. Jazmín Cárdenas" o la etiqueta del valor especial. */
export function nombreCompleto(p: Pick<Pediatra, 'titulo' | 'nombre'>): string {
  return p.titulo ? `${p.titulo}. ${p.nombre}` : p.nombre;
}

/** "DRA JAZMIN CARDENAS": formato de la columna PEDIATRA del Excel (§6.5). */
export function nombreExport(p: Pick<Pediatra, 'titulo' | 'nombre'>): string {
  return normalizeText(p.titulo ? `${p.titulo} ${p.nombre}` : p.nombre);
}

export async function getPediatra(db: Db, id: string): Promise<Pediatra> {
  const row = await db.get<Row>(`SELECT ${COLS} FROM pediatras WHERE id = ?`, [id]);
  if (!row) throw new AppError('NOT_FOUND', 'Pediatra no encontrado');
  return toPediatra(row);
}

export async function listPediatras(
  db: Db,
  opts: { incluirInactivos?: boolean } = {},
): Promise<PediatraConUso[]> {
  const rows = await db.all<Row & { n: number }>(
    `SELECT ${COLS.split(', ')
      .map((c) => `p.${c}`)
      .join(', ')},
            (SELECT COUNT(*) FROM atenciones a WHERE a.pediatra_id = p.id AND a.deleted_at IS NULL) AS n
       FROM pediatras p
      WHERE p.fusionado_en IS NULL ${opts.incluirInactivos ? '' : 'AND p.active = 1'}
      ORDER BY p.especial IS NULL, p.nombre_norm`,
  );
  return rows.map((r) => ({ ...toPediatra(r), atenciones: r.n }));
}

/**
 * Búsqueda para el formulario: activos, no fusionados, ordenados por
 * similitud con el texto. Los valores especiales siempre se incluyen al final.
 */
export async function buscarPediatras(db: Db, query: string, limit = 8): Promise<Sugerencia[]> {
  const q = normalizePersonName(query);
  const rows = await db.all<Row>(`SELECT ${COLS} FROM pediatras WHERE active = 1 AND fusionado_en IS NULL`);
  const scored = rows.map((r) => {
    if (!q) return { pediatra: toPediatra(r), score: 0 };
    const prefix =
      r.nombre_norm.split(' ').some((t) => t.startsWith(q)) || r.nombre_norm.startsWith(q) ? 0.95 : 0;
    const contains = r.nombre_norm.includes(q) ? 0.9 : 0;
    return { pediatra: toPediatra(r), score: Math.max(prefix, contains, nameSimilarity(q, r.nombre_norm)) };
  });
  const normales = scored
    .filter((s) => !s.pediatra.especial && (!q || s.score >= 0.5))
    .sort((a, b) => b.score - a.score || a.pediatra.nombre.localeCompare(b.pediatra.nombre, 'es'))
    .slice(0, limit);
  const especiales = scored.filter((s) => s.pediatra.especial);
  return [...normales, ...especiales];
}

/** Posibles duplicados de un nombre nuevo (detección al dar de alta). */
export async function similares(db: Db, nombre: string, excluirId?: string): Promise<Sugerencia[]> {
  const q = normalizePersonName(nombre);
  const rows = await db.all<Row>(
    `SELECT ${COLS} FROM pediatras WHERE fusionado_en IS NULL AND especial IS NULL`,
  );
  return rows
    .filter((r) => r.id !== excluirId)
    .map((r) => ({ pediatra: toPediatra(r), score: nameSimilarity(q, r.nombre_norm) }))
    .filter((s) => s.score >= UMBRAL_SIMILAR)
    .sort((a, b) => b.score - a.score);
}

/** Pares de posibles duplicados entre pediatras existentes (sugerencia automática, §9.6). */
export async function posiblesDuplicados(db: Db): Promise<{ a: Pediatra; b: Pediatra; score: number }[]> {
  const rows = await db.all<Row>(
    `SELECT ${COLS} FROM pediatras WHERE fusionado_en IS NULL AND especial IS NULL`,
  );
  const out: { a: Pediatra; b: Pediatra; score: number }[] = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const score = nameSimilarity(rows[i]!.nombre_norm, rows[j]!.nombre_norm);
      if (score >= UMBRAL_SIMILAR) out.push({ a: toPediatra(rows[i]!), b: toPediatra(rows[j]!), score });
    }
  }
  return out.sort((x, y) => y.score - x.score);
}

export const pediatraSchema = z.object({
  titulo: z.enum(['Dr', 'Dra']),
  nombre: z
    .string()
    .trim()
    .min(2, 'Escribe el nombre')
    .max(80)
    .transform((s) => s.replace(/\s+/g, ' ')),
  telefono: z
    .string()
    .trim()
    .regex(/^\d{10}$/, '10 dígitos')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  notas: z.string().trim().max(300).optional(),
});
export type NuevoPediatra = z.input<typeof pediatraSchema>;

export type AltaResultado =
  { status: 'creado'; pediatra: Pediatra } | { status: 'similares'; sugerencias: Sugerencia[] };

/**
 * Alta (rápida desde el formulario o desde administración). Si hay nombres
 * parecidos devuelve las sugerencias y no crea nada, salvo `forzar = true`.
 */
export async function crearPediatra(
  ctx: ServiceContext,
  input: NuevoPediatra,
  forzar = false,
): Promise<AltaResultado> {
  assertCan(ctx.actor, 'pediatras.alta_rapida');
  const d = parseOrThrow(pediatraSchema, input);
  const nombreNorm = normalizePersonName(d.nombre);
  const exacto = await ctx.db.get<Row>(
    `SELECT ${COLS} FROM pediatras WHERE nombre_norm = ? AND fusionado_en IS NULL AND especial IS NULL`,
    [nombreNorm],
  );
  if (exacto) throw new AppError('CONFLICT', `Ya existe ${nombreCompleto(toPediatra(exacto))}`);
  if (!forzar) {
    const sugerencias = await similares(ctx.db, d.nombre);
    if (sugerencias.length) return { status: 'similares', sugerencias };
  }

  const id = newId();
  const now = clock.nowIso();
  await ctx.db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO pediatras (id, titulo, nombre, nombre_norm, especial, telefono, notas, active,
         created_at, created_by, updated_at, updated_by)
       VALUES (?, ?, ?, ?, NULL, ?, ?, 1, ?, ?, ?, ?)`,
      [
        id,
        d.titulo,
        d.nombre,
        nombreNorm,
        d.telefono ?? null,
        d.notas || null,
        now,
        ctx.actor.id,
        now,
        ctx.actor.id,
      ],
    );
    await registrar(tx, ctx.actor, {
      accion: 'crear',
      entidad: 'pediatra',
      entidadId: id,
      despues: { titulo: d.titulo, nombre: d.nombre },
    });
  });
  return { status: 'creado', pediatra: await getPediatra(ctx.db, id) };
}

export async function actualizarPediatra(
  ctx: ServiceContext,
  id: string,
  input: NuevoPediatra,
): Promise<Pediatra> {
  assertCan(ctx.actor, 'catalogos.editar');
  const antes = await getPediatra(ctx.db, id);
  if (antes.especial) throw new AppError('PROTECTED', 'Los valores especiales no se editan');
  const d = parseOrThrow(pediatraSchema, input);
  return ctx.db.transaction(async (tx) => {
    await tx.run(
      `UPDATE pediatras SET titulo = ?, nombre = ?, nombre_norm = ?, telefono = ?, notas = ?, updated_at = ?, updated_by = ?
        WHERE id = ?`,
      [
        d.titulo,
        d.nombre,
        normalizePersonName(d.nombre),
        d.telefono ?? null,
        d.notas || null,
        clock.nowIso(),
        ctx.actor.id,
        id,
      ],
    );
    const despues = await getPediatra(tx, id);
    await registrar(tx, ctx.actor, {
      accion: 'editar',
      entidad: 'pediatra',
      entidadId: id,
      antes: { ...antes },
      despues: { ...despues },
    });
    return despues;
  });
}

export async function setPediatraActivo(ctx: ServiceContext, id: string, active: boolean) {
  assertCan(ctx.actor, 'catalogos.editar');
  const p = await getPediatra(ctx.db, id);
  if (p.especial && !active) throw new AppError('PROTECTED', 'Los valores especiales no se desactivan');
  await ctx.db.transaction(async (tx) => {
    await tx.run('UPDATE pediatras SET active = ?, updated_at = ?, updated_by = ? WHERE id = ?', [
      active ? 1 : 0,
      clock.nowIso(),
      ctx.actor.id,
      id,
    ]);
    await registrar(tx, ctx.actor, {
      accion: active ? 'activar' : 'desactivar',
      entidad: 'pediatra',
      entidadId: id,
    });
  });
}

export async function borrarPediatra(ctx: ServiceContext, id: string) {
  assertCan(ctx.actor, 'catalogos.editar');
  const p = await getPediatra(ctx.db, id);
  if (p.especial) throw new AppError('PROTECTED', 'Los valores especiales no se borran');
  const uso = await ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM atenciones WHERE pediatra_id = ?', [
    id,
  ]);
  if (uso?.n) throw new AppError('IN_USE', `Tiene ${uso.n} atenciones; fusiónalo con el registro correcto`);
  const ref = await ctx.db.get('SELECT 1 FROM pediatras WHERE fusionado_en = ?', [id]);
  if (ref) throw new AppError('IN_USE', 'Otros registros se fusionaron en este pediatra');
  await ctx.db.transaction(async (tx) => {
    await tx.run('DELETE FROM import_aliases WHERE valor_id = ?', [id]);
    await tx.run('DELETE FROM pediatras WHERE id = ?', [id]);
    await registrar(tx, ctx.actor, { accion: 'borrar', entidad: 'pediatra', entidadId: id, antes: { ...p } });
  });
}

/**
 * Fusiona `origenId` en `destinoId` (§9.6): reasigna atenciones y alias,
 * crea un alias con el nombre del origen para el importador, y deja el
 * origen inactivo apuntando al destino. No se borra: queda trazabilidad.
 */
export async function fusionarPediatras(ctx: ServiceContext, origenId: string, destinoId: string) {
  assertCan(ctx.actor, 'pediatras.fusionar');
  if (origenId === destinoId) throw new AppError('VALIDATION', 'Elige dos pediatras distintos');
  const origen = await getPediatra(ctx.db, origenId);
  const destino = await getPediatra(ctx.db, destinoId);
  if (origen.especial || destino.especial)
    throw new AppError('PROTECTED', 'No se pueden fusionar valores especiales');
  if (destino.fusionadoEn) throw new AppError('VALIDATION', 'El destino ya fue fusionado en otro registro');

  return ctx.db.transaction(async (tx) => {
    const now = clock.nowIso();
    const r = await tx.run(
      'UPDATE atenciones SET pediatra_id = ?, updated_at = ?, updated_by = ? WHERE pediatra_id = ?',
      [destinoId, now, ctx.actor.id, origenId],
    );
    await tx.run("UPDATE import_aliases SET valor_id = ? WHERE campo = 'pediatra' AND valor_id = ?", [
      destinoId,
      origenId,
    ]);
    await tx.run('UPDATE pediatras SET fusionado_en = ? WHERE fusionado_en = ?', [destinoId, origenId]);
    for (const alias of [nombreExport(origen), normalizeText(origen.nombre)]) {
      await tx.run(
        `INSERT INTO import_aliases (campo, alias_norm, valor_id) VALUES ('pediatra', ?, ?)
         ON CONFLICT(campo, alias_norm) DO UPDATE SET valor_id = excluded.valor_id`,
        [alias, destinoId],
      );
    }
    await tx.run(
      'UPDATE pediatras SET active = 0, fusionado_en = ?, updated_at = ?, updated_by = ? WHERE id = ?',
      [destinoId, now, ctx.actor.id, origenId],
    );
    await registrar(tx, ctx.actor, {
      accion: 'fusionar',
      entidad: 'pediatra',
      entidadId: origenId,
      antes: { nombre: nombreCompleto(origen) },
      despues: { fusionadoEn: destinoId, nombre: nombreCompleto(destino), atencionesReasignadas: r.changes },
    });
    return { atencionesReasignadas: r.changes };
  });
}
