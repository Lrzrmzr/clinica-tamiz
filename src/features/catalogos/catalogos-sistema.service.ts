import { z } from 'zod';
import { registrar } from '@/core/audit/bitacora';
import { assertCan } from '@/core/auth/actor';
import type { Db } from '@/core/db/adapter';
import { AppError } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { clock } from '@/core/utils/clock';
import { newId } from '@/core/utils/ids';
import { normalizeText } from '@/core/utils/normalize';
import { parseOrThrow } from '@/core/validation/parse';
import type { Catalogo, CatalogoItem, CatalogoSistema, Impacto } from './catalogos.types';
import { CATALOGOS_SISTEMA } from './catalogos.types';

/** Columnas de `atenciones` que referencian cada catálogo de sistema. */
export const COLUMNAS_POR_CATALOGO: Record<CatalogoSistema, string[]> = {
  genero: ['genero_id'],
  rango_edad_paciente: ['rango_edad_id'],
  rango_edad_padres: ['madre_rango_edad_id', 'padre_rango_edad_id'],
  escolaridad: ['madre_escolaridad_id', 'padre_escolaridad_id'],
  institucion: ['institucion_id'],
};

interface ItemRow {
  id: string;
  catalogo: CatalogoSistema;
  code: string;
  label: string;
  export_label: string | null;
  sort_order: number;
  active: number;
  solo_historico: number;
  sistema: number;
}

const toItem = (r: ItemRow): CatalogoItem => ({
  id: r.id,
  catalogo: r.catalogo,
  code: r.code,
  label: r.label,
  exportLabel: r.export_label,
  sortOrder: r.sort_order,
  active: r.active === 1,
  soloHistorico: r.solo_historico === 1,
  sistema: r.sistema === 1,
});

const ITEM_COLS = 'id, catalogo, code, label, export_label, sort_order, active, solo_historico, sistema';

export async function listCatalogos(db: Db): Promise<Catalogo[]> {
  const rows = await db.all<{
    key: CatalogoSistema;
    nombre: string;
    proteccion: 'alta' | 'normal';
    permite_agregar: number;
  }>('SELECT key, nombre, proteccion, permite_agregar FROM catalogos');
  const order = (k: string) => CATALOGOS_SISTEMA.indexOf(k as CatalogoSistema);
  return rows
    .map((r) => ({
      key: r.key,
      nombre: r.nombre,
      proteccion: r.proteccion,
      permiteAgregar: r.permite_agregar === 1,
    }))
    .sort((a, b) => order(a.key) - order(b.key));
}

export async function getCatalogo(db: Db, key: CatalogoSistema): Promise<Catalogo> {
  const c = (await listCatalogos(db)).find((x) => x.key === key);
  if (!c) throw new AppError('NOT_FOUND', 'Catálogo no encontrado');
  return c;
}

export async function listItems(db: Db, catalogo?: CatalogoSistema): Promise<CatalogoItem[]> {
  const rows = await db.all<ItemRow>(
    `SELECT ${ITEM_COLS} FROM catalogo_items ${catalogo ? 'WHERE catalogo = ?' : ''} ORDER BY catalogo, sort_order, label`,
    catalogo ? [catalogo] : [],
  );
  return rows.map(toItem);
}

export async function getItem(db: Db, id: string): Promise<CatalogoItem> {
  const row = await db.get<ItemRow>(`SELECT ${ITEM_COLS} FROM catalogo_items WHERE id = ?`, [id]);
  if (!row) throw new AppError('NOT_FOUND', 'Elemento de catálogo no encontrado');
  return toItem(row);
}

/** Cuántas atenciones (incluidas las eliminadas) usan el ítem y en qué rango de fechas. */
export async function impactoItem(db: Db, item: Pick<CatalogoItem, 'id' | 'catalogo'>): Promise<Impacto> {
  const cols = COLUMNAS_POR_CATALOGO[item.catalogo];
  const where = cols.map((c) => `${c} = ?`).join(' OR ');
  const row = await db.get<{ n: number; desde: string | null; hasta: string | null }>(
    `SELECT COUNT(*) AS n, MIN(fecha) AS desde, MAX(fecha) AS hasta FROM atenciones WHERE ${where}`,
    cols.map(() => item.id),
  );
  return { atenciones: row?.n ?? 0, desde: row?.desde ?? null, hasta: row?.hasta ?? null };
}

function permisoPara(cat: Catalogo) {
  return cat.proteccion === 'alta' ? 'catalogos.editar_protegidos' : 'catalogos.editar';
}

function exigirMotivo(cat: Catalogo, motivo: string | undefined) {
  if (cat.proteccion === 'alta' && !motivo?.trim()) {
    throw new AppError('VALIDATION', 'Indica el motivo del cambio (catálogo protegido)', [
      { field: 'motivo', message: 'Obligatorio' },
    ]);
  }
}

const codeSchema = z
  .string()
  .trim()
  .min(1, 'Obligatorio')
  .max(20)
  .regex(/^[A-Z0-9_]+$/, 'Solo mayúsculas, números y guion bajo');

export const nuevoItemSchema = z.object({
  code: codeSchema,
  label: z.string().trim().min(1, 'Obligatorio').max(60),
  exportLabel: z.string().trim().max(60).optional(),
});
export type NuevoItem = z.infer<typeof nuevoItemSchema>;

export async function crearItem(
  ctx: ServiceContext,
  catalogo: CatalogoSistema,
  input: NuevoItem,
  motivo?: string,
): Promise<CatalogoItem> {
  const cat = await getCatalogo(ctx.db, catalogo);
  assertCan(ctx.actor, permisoPara(cat));
  if (!cat.permiteAgregar)
    throw new AppError('PROTECTED', `El catálogo "${cat.nombre}" no permite agregar valores`);
  exigirMotivo(cat, motivo);
  const data = parseOrThrow(nuevoItemSchema, input);

  return ctx.db.transaction(async (tx) => {
    const dup = await tx.get('SELECT 1 FROM catalogo_items WHERE catalogo = ? AND code = ?', [
      catalogo,
      data.code,
    ]);
    if (dup)
      throw new AppError('CONFLICT', `Ya existe el código ${data.code}`, [
        { field: 'code', message: 'Duplicado' },
      ]);
    const max = await tx.get<{ m: number | null }>(
      'SELECT MAX(sort_order) AS m FROM catalogo_items WHERE catalogo = ?',
      [catalogo],
    );
    const id = newId();
    const now = clock.nowIso();
    await tx.run(
      `INSERT INTO catalogo_items (id, catalogo, code, label, export_label, sort_order, active, solo_historico, sistema,
         created_at, created_by, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, 1, 0, 0, ?, ?, ?, ?)`,
      [
        id,
        catalogo,
        data.code,
        data.label,
        data.exportLabel || null,
        (max?.m ?? 0) + 1,
        now,
        ctx.actor.id,
        now,
        ctx.actor.id,
      ],
    );
    await tx.run('INSERT OR IGNORE INTO import_aliases (campo, alias_norm, valor_id) VALUES (?, ?, ?)', [
      catalogo,
      normalizeText(data.label),
      id,
    ]);
    const item = toItem(
      (await tx.get<ItemRow>(`SELECT ${ITEM_COLS} FROM catalogo_items WHERE id = ?`, [id]))!,
    );
    await registrar(tx, ctx.actor, {
      accion: 'crear',
      entidad: 'catalogo_item',
      entidadId: id,
      despues: { ...item },
      motivo,
    });
    return item;
  });
}

export const itemPatchSchema = z.object({
  label: z.string().trim().min(1).max(60).optional(),
  exportLabel: z.string().trim().max(60).nullable().optional(),
  soloHistorico: z.boolean().optional(),
});
export type ItemPatch = z.infer<typeof itemPatchSchema>;

/**
 * Edita etiqueta, etiqueta de exportación o "solo histórico". El código es
 * inmutable (no forma parte del patch y la BD lo impide con un trigger).
 */
export async function actualizarItem(ctx: ServiceContext, id: string, patch: ItemPatch, motivo?: string) {
  const antes = await getItem(ctx.db, id);
  const cat = await getCatalogo(ctx.db, antes.catalogo);
  assertCan(ctx.actor, permisoPara(cat));
  exigirMotivo(cat, motivo);
  if ('code' in (patch as object)) throw new AppError('PROTECTED', 'El código no se puede modificar');
  const data = parseOrThrow(itemPatchSchema, patch);

  return ctx.db.transaction(async (tx) => {
    await tx.run(
      `UPDATE catalogo_items SET
         label = COALESCE(?, label),
         export_label = CASE WHEN ? THEN ? ELSE export_label END,
         solo_historico = COALESCE(?, solo_historico),
         updated_at = ?, updated_by = ?
       WHERE id = ?`,
      [
        data.label ?? null,
        data.exportLabel !== undefined ? 1 : 0,
        data.exportLabel || null,
        data.soloHistorico === undefined ? null : data.soloHistorico ? 1 : 0,
        clock.nowIso(),
        ctx.actor.id,
        id,
      ],
    );
    const despues = await getItem(tx, id);
    await registrar(tx, ctx.actor, {
      accion: 'editar',
      entidad: 'catalogo_item',
      entidadId: id,
      antes: { ...antes },
      despues: { ...despues },
      motivo,
    });
    return despues;
  });
}

export async function setItemActivo(ctx: ServiceContext, id: string, active: boolean, motivo?: string) {
  const item = await getItem(ctx.db, id);
  const cat = await getCatalogo(ctx.db, item.catalogo);
  assertCan(ctx.actor, permisoPara(cat));
  exigirMotivo(cat, motivo);
  if (!active && item.sistema) {
    throw new AppError('PROTECTED', `"${item.label}" es un valor de sistema y no se puede desactivar`);
  }
  if (item.active === active) return item;
  if (!active) {
    const restantes = await ctx.db.get<{ n: number }>(
      'SELECT COUNT(*) AS n FROM catalogo_items WHERE catalogo = ? AND active = 1 AND id <> ?',
      [item.catalogo, id],
    );
    if (!restantes?.n) throw new AppError('PROTECTED', 'El catálogo debe conservar al menos un valor activo');
  }
  return ctx.db.transaction(async (tx) => {
    await tx.run('UPDATE catalogo_items SET active = ?, updated_at = ?, updated_by = ? WHERE id = ?', [
      active ? 1 : 0,
      clock.nowIso(),
      ctx.actor.id,
      id,
    ]);
    await registrar(tx, ctx.actor, {
      accion: active ? 'activar' : 'desactivar',
      entidad: 'catalogo_item',
      entidadId: id,
      motivo,
    });
    return getItem(tx, id);
  });
}

export async function reordenarItems(ctx: ServiceContext, catalogo: CatalogoSistema, idsEnOrden: string[]) {
  const cat = await getCatalogo(ctx.db, catalogo);
  assertCan(ctx.actor, permisoPara(cat));
  const actuales = await listItems(ctx.db, catalogo);
  const set = new Set(actuales.map((i) => i.id));
  if (idsEnOrden.length !== set.size || !idsEnOrden.every((i) => set.has(i))) {
    throw new AppError('VALIDATION', 'El nuevo orden debe incluir todos los valores del catálogo');
  }
  await ctx.db.transaction(async (tx) => {
    const now = clock.nowIso();
    for (const [i, id] of idsEnOrden.entries()) {
      await tx.run('UPDATE catalogo_items SET sort_order = ?, updated_at = ?, updated_by = ? WHERE id = ?', [
        i + 1,
        now,
        ctx.actor.id,
        id,
      ]);
    }
    await registrar(tx, ctx.actor, {
      accion: 'editar',
      entidad: 'catalogo_item',
      entidadId: catalogo,
      despues: { orden: idsEnOrden },
    });
  });
}

/** Borrado físico: solo si el valor nunca se usó y no es de sistema (§9.7). */
export async function borrarItem(ctx: ServiceContext, id: string, motivo?: string) {
  const item = await getItem(ctx.db, id);
  const cat = await getCatalogo(ctx.db, item.catalogo);
  assertCan(ctx.actor, permisoPara(cat));
  exigirMotivo(cat, motivo);
  if (item.sistema) throw new AppError('PROTECTED', 'Los valores de sistema no se pueden borrar');
  const impacto = await impactoItem(ctx.db, item);
  if (impacto.atenciones > 0) {
    throw new AppError(
      'IN_USE',
      `Se usa en ${impacto.atenciones} atenciones; desactívalo en lugar de borrarlo`,
    );
  }
  await ctx.db.transaction(async (tx) => {
    await tx.run('DELETE FROM import_aliases WHERE valor_id = ?', [id]);
    await tx.run('DELETE FROM catalogo_items WHERE id = ?', [id]);
    await registrar(tx, ctx.actor, {
      accion: 'borrar',
      entidad: 'catalogo_item',
      entidadId: id,
      antes: { ...item },
      motivo,
    });
  });
}
