import type { Actor } from '@/core/auth/actor';
import type { Db } from '@/core/db/adapter';
import { clock } from '@/core/utils/clock';
import { newId } from '@/core/utils/ids';

export type AccionBitacora =
  | 'crear'
  | 'editar'
  | 'eliminar'
  | 'restaurar_registro'
  | 'desactivar'
  | 'activar'
  | 'borrar'
  | 'fusionar'
  | 'importar'
  | 'respaldo_crear'
  | 'respaldo_restaurar'
  | 'config_importar'
  | 'completar'
  | 'cancelar'
  | 'purgar'
  | 'promover';

export type EntidadBitacora =
  | 'atencion'
  | 'atencion_estudio'
  | 'catalogo_item'
  | 'paquete'
  | 'estudio'
  | 'medio_referencia'
  | 'pediatra'
  | 'import_alias'
  | 'app_settings'
  | 'usuario'
  | 'base_datos'
  | 'texto_libre';

type Plain = Record<string, unknown>;

/**
 * Devuelve solo los campos que cambiaron entre `antes` y `despues`, para no
 * duplicar registros completos en la bitácora (§9.5).
 */
export function diffFields(
  antes: Plain | null,
  despues: Plain | null,
): { antes: Plain | null; despues: Plain | null } {
  if (!antes || !despues) return { antes, despues };
  const a: Plain = {};
  const d: Plain = {};
  const keys = new Set([...Object.keys(antes), ...Object.keys(despues)]);
  for (const k of keys) {
    if (k === 'updated_at' || k === 'updated_by') continue;
    if (JSON.stringify(antes[k]) !== JSON.stringify(despues[k])) {
      a[k] = antes[k];
      d[k] = despues[k];
    }
  }
  return { antes: a, despues: d };
}

export interface RegistroBitacora {
  accion: AccionBitacora;
  entidad: EntidadBitacora;
  entidadId?: string | null;
  antes?: Plain | null;
  despues?: Plain | null;
  motivo?: string | null;
}

/** Registra un cambio. Debe llamarse con el `tx` de la misma transacción que el cambio. */
export async function registrar(tx: Db, actor: Actor, r: RegistroBitacora): Promise<void> {
  const { antes, despues } = diffFields(r.antes ?? null, r.despues ?? null);
  await tx.run(
    `INSERT INTO bitacora (id, fecha, usuario_id, device_id, accion, entidad, entidad_id, antes_json, despues_json, motivo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      clock.nowIso(),
      actor.id,
      actor.deviceId,
      r.accion,
      r.entidad,
      r.entidadId ?? null,
      antes ? JSON.stringify(antes) : null,
      despues ? JSON.stringify(despues) : null,
      r.motivo?.trim() || null,
    ],
  );
}

export interface BitacoraEntry {
  id: string;
  fecha: string;
  usuario: string;
  accion: AccionBitacora;
  entidad: EntidadBitacora;
  entidadId: string | null;
  antes: Plain | null;
  despues: Plain | null;
  motivo: string | null;
}

export interface BitacoraFiltro {
  desde?: string;
  hasta?: string;
  entidad?: EntidadBitacora;
  entidadId?: string;
  accion?: AccionBitacora;
  limit?: number;
  offset?: number;
}

export async function consultarBitacora(db: Db, f: BitacoraFiltro = {}): Promise<BitacoraEntry[]> {
  const where: string[] = [];
  const params: (string | number)[] = [];
  const add = (value: string | undefined, clause: string) => {
    if (!value) return;
    where.push(clause);
    params.push(value);
  };
  add(f.desde, 'b.fecha >= ?');
  add(f.hasta, 'b.fecha < ?');
  add(f.entidad, 'b.entidad = ?');
  add(f.entidadId, 'b.entidad_id = ?');
  add(f.accion, 'b.accion = ?');
  const rows = await db.all<{
    id: string;
    fecha: string;
    usuario: string;
    accion: AccionBitacora;
    entidad: EntidadBitacora;
    entidad_id: string | null;
    antes_json: string | null;
    despues_json: string | null;
    motivo: string | null;
  }>(
    `SELECT b.id, b.fecha, u.nombre AS usuario, b.accion, b.entidad, b.entidad_id, b.antes_json, b.despues_json, b.motivo
       FROM bitacora b JOIN usuarios u ON u.id = b.usuario_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY b.fecha DESC, b.rowid DESC
      LIMIT ? OFFSET ?`,
    [...params, f.limit ?? 200, f.offset ?? 0],
  );
  return rows.map((r) => ({
    id: r.id,
    fecha: r.fecha,
    usuario: r.usuario,
    accion: r.accion,
    entidad: r.entidad,
    entidadId: r.entidad_id,
    antes: r.antes_json ? (JSON.parse(r.antes_json) as Plain) : null,
    despues: r.despues_json ? (JSON.parse(r.despues_json) as Plain) : null,
    motivo: r.motivo,
  }));
}

/** Depura entradas anteriores a `antesDe` (ISO). Devuelve cuántas se borraron. */
export async function depurarBitacora(db: Db, antesDe: string): Promise<number> {
  const r = await db.run('DELETE FROM bitacora WHERE fecha < ?', [antesDe]);
  return r.changes;
}
