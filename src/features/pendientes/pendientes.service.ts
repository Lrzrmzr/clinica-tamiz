import { registrar } from '@/core/audit/bitacora';
import { assertCan } from '@/core/auth/actor';
import type { Db } from '@/core/db/adapter';
import { AppError } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { clock } from '@/core/utils/clock';
import { diffDays, isValidIsoDate, today } from '@/core/utils/dates';

export interface Pendiente {
  atencionId: string;
  folio: number;
  fecha: string;
  dias: number;
  paquete: string;
  contacto: string | null;
  estudios: { estudioId: string; code: string; label: string }[];
}

/**
 * Atenciones con al menos un estudio pendiente, de la más antigua a la más
 * reciente (§5.3). `minDias` filtra las que superan N días.
 */
export async function listPendientes(db: Db, opts: { minDias?: number } = {}): Promise<Pendiente[]> {
  const rows = await db.all<{
    atencion_id: string;
    folio: number;
    fecha: string;
    paquete: string;
    contacto: string | null;
    estudio_id: string;
    code: string;
    label: string;
  }>(
    `SELECT a.id AS atencion_id, a.folio, a.fecha, p.label AS paquete, a.contacto, e.id AS estudio_id, e.code, e.label
       FROM atencion_estudios ae
       JOIN atenciones a ON a.id = ae.atencion_id
       JOIN paquetes p ON p.id = a.paquete_id
       JOIN estudios e ON e.id = ae.estudio_id
      WHERE ae.estado = 'pendiente' AND a.deleted_at IS NULL
      ORDER BY a.fecha, a.folio, e.sort_order`,
  );
  const hoy = today();
  const byId = new Map<string, Pendiente>();
  for (const r of rows) {
    let p = byId.get(r.atencion_id);
    if (!p) {
      p = {
        atencionId: r.atencion_id,
        folio: r.folio,
        fecha: r.fecha,
        dias: diffDays(r.fecha, hoy),
        paquete: r.paquete,
        contacto: r.contacto,
        estudios: [],
      };
      byId.set(r.atencion_id, p);
    }
    p.estudios.push({ estudioId: r.estudio_id, code: r.code, label: r.label });
  }
  const list = [...byId.values()];
  return opts.minDias ? list.filter((p) => p.dias >= opts.minDias!) : list;
}

/** Número de estudios pendientes (insignia de navegación). */
export async function contarPendientes(db: Db): Promise<number> {
  const r = await db.get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM atencion_estudios ae JOIN atenciones a ON a.id = ae.atencion_id
      WHERE ae.estado = 'pendiente' AND a.deleted_at IS NULL`,
  );
  return r?.n ?? 0;
}

async function cambiarEstado(
  ctx: ServiceContext,
  atencionId: string,
  estudioId: string,
  estado: 'realizado' | 'cancelado',
  fecha: string,
) {
  assertCan(ctx.actor, 'pendientes.completar');
  const row = await ctx.db.get<{ estado: string; fecha: string; deleted_at: string | null }>(
    `SELECT ae.estado, a.fecha, a.deleted_at FROM atencion_estudios ae JOIN atenciones a ON a.id = ae.atencion_id
      WHERE ae.atencion_id = ? AND ae.estudio_id = ?`,
    [atencionId, estudioId],
  );
  if (!row || row.deleted_at) throw new AppError('NOT_FOUND', 'Estudio no encontrado');
  if (row.estado !== 'pendiente') throw new AppError('VALIDATION', 'El estudio ya no está pendiente');
  if (estado === 'realizado') {
    if (!isValidIsoDate(fecha)) throw new AppError('VALIDATION', 'Fecha inválida');
    if (fecha > today()) throw new AppError('VALIDATION', 'La fecha no puede ser futura');
    if (fecha < row.fecha) throw new AppError('VALIDATION', 'La fecha es anterior a la atención');
  }
  await ctx.db.transaction(async (tx) => {
    await tx.run(
      `UPDATE atencion_estudios SET estado = ?, fecha_realizado = ?, realizado_by = ?
        WHERE atencion_id = ? AND estudio_id = ?`,
      [
        estado,
        estado === 'realizado' ? fecha : null,
        estado === 'realizado' ? ctx.actor.id : null,
        atencionId,
        estudioId,
      ],
    );
    await tx.run('UPDATE atenciones SET updated_at = ?, updated_by = ? WHERE id = ?', [
      clock.nowIso(),
      ctx.actor.id,
      atencionId,
    ]);
    await registrar(tx, ctx.actor, {
      accion: estado === 'realizado' ? 'completar' : 'cancelar',
      entidad: 'atencion_estudio',
      entidadId: `${atencionId}:${estudioId}`,
      antes: { estado: 'pendiente' },
      despues: { estado, ...(estado === 'realizado' ? { fecha } : {}) },
    });
  });
}

/** Marca un pendiente como realizado; equivale a la antigua columna FECHA DE CONT. */
export function completarPendiente(
  ctx: ServiceContext,
  atencionId: string,
  estudioId: string,
  fecha = today(),
) {
  return cambiarEstado(ctx, atencionId, estudioId, 'realizado', fecha);
}

/** El paciente ya no hará el estudio. Cuenta aparte en reportes. */
export function cancelarPendiente(ctx: ServiceContext, atencionId: string, estudioId: string) {
  return cambiarEstado(ctx, atencionId, estudioId, 'cancelado', today());
}
