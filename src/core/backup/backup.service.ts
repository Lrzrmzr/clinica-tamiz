import { registrar } from '@/core/audit/bitacora';
import { assertCan } from '@/core/auth/actor';
import type { DatabaseAdapter } from '@/core/db/adapter';
import { MIGRATIONS } from '@/core/db/migrations';
import { migrate } from '@/core/db/migrator';
import { AppError } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { getSetting, writeSetting } from '@/core/settings/settings';
import { clock } from '@/core/utils/clock';
import { newId } from '@/core/utils/ids';
import { decryptPayload, encryptPayload } from './crypto';
import { MAX_SNAPSHOTS, snapshots, type Snapshot } from './snapshots';

const SQLITE_MAGIC = 'SQLite format 3\0';
const isSqlite = (b: Uint8Array) => new TextDecoder().decode(b.slice(0, 16)) === SQLITE_MAGIC;

async function schemaVersion(db: DatabaseAdapter): Promise<number> {
  return (await db.get<{ v: number | null }>('SELECT MAX(version) AS v FROM schema_migrations'))?.v ?? 0;
}

/** Respaldo completo cifrado con contraseña (§10). */
export async function crearRespaldo(ctx: ServiceContext, password: string): Promise<Uint8Array> {
  assertCan(ctx.actor, 'respaldos.crear');
  const data = await ctx.db.exportBinary();
  const file = await encryptPayload(data, password, {
    createdAt: clock.nowIso(),
    schemaVersion: await schemaVersion(ctx.db),
    device: ctx.actor.deviceId,
    kind: 'database',
  });
  await ctx.db.transaction(async (tx) => {
    await writeSetting(tx, ctx, 'respaldo.ultimo', clock.nowIso());
    await registrar(tx, ctx.actor, {
      accion: 'respaldo_crear',
      entidad: 'base_datos',
      despues: { bytes: file.length },
    });
  });
  return file;
}

/** Respaldo automático local antes de un cambio masivo. Conserva los últimos N. */
export async function autoSnapshot(db: DatabaseAdapter, motivo: string): Promise<Snapshot> {
  const data = await db.exportBinary();
  const s: Snapshot = { id: newId(), createdAt: clock.nowIso(), motivo, size: data.length };
  const store = snapshots.get();
  await store.save(s, data);
  const all = await store.list();
  for (const old of all.slice(MAX_SNAPSHOTS)) await store.remove(old.id);
  return s;
}

/**
 * Reemplaza la base por `data`, aplica migraciones pendientes (un respaldo
 * de una versión anterior se actualiza) y valida que tenga administrador.
 * Si algo falla, regresa a la base anterior.
 */
async function reemplazarBase(
  ctx: ServiceContext,
  data: Uint8Array,
  motivo: string,
  detalle: Record<string, unknown>,
) {
  if (!isSqlite(data)) throw new AppError('BACKUP', 'El respaldo no contiene una base de datos válida');
  const deviceId = ctx.actor.deviceId;
  const anterior = await ctx.db.exportBinary();
  await autoSnapshot(ctx.db, `Antes de ${motivo}`);
  try {
    await ctx.db.importBinary(data);
    await migrate(ctx.db, MIGRATIONS);
    const admin = await ctx.db.get<{ id: string }>('SELECT id FROM usuarios WHERE es_sistema = 1 LIMIT 1');
    if (!admin) throw new AppError('BACKUP', 'El respaldo no tiene usuario administrador');
    // Este dispositivo conserva su propio device_id: lo que se capture aquí queda atribuido a él.
    const actor = { ...ctx.actor, id: admin.id };
    await ctx.db.transaction(async (tx) => {
      await writeSetting(tx, { db: ctx.db, actor }, 'device.id', deviceId);
      await registrar(tx, actor, { accion: 'respaldo_restaurar', entidad: 'base_datos', despues: detalle });
    });
  } catch (e) {
    await ctx.db.importBinary(anterior);
    throw e instanceof AppError
      ? e
      : new AppError('BACKUP', 'No se pudo restaurar el respaldo; la base no cambió');
  }
}

/** Restaura un respaldo cifrado. Tras restaurar, la app debe reiniciar la sesión. */
export async function restaurarRespaldo(ctx: ServiceContext, file: Uint8Array, password: string) {
  assertCan(ctx.actor, 'respaldos.restaurar');
  const { header, payload } = await decryptPayload(file, password);
  if (header.kind !== 'database')
    throw new AppError('BACKUP', 'El archivo es una configuración, no un respaldo completo');
  const max = Math.max(...MIGRATIONS.map((m) => m.version));
  if (header.schemaVersion > max) {
    throw new AppError(
      'BACKUP',
      'El respaldo es de una versión más nueva de la app; actualiza la app primero',
    );
  }
  await reemplazarBase(ctx, payload, 'restaurar respaldo', {
    origen: header.device,
    fecha: header.createdAt,
  });
  return header;
}

export async function restaurarSnapshot(ctx: ServiceContext, id: string) {
  assertCan(ctx.actor, 'respaldos.restaurar');
  const data = await snapshots.get().load(id);
  if (!data) throw new AppError('NOT_FOUND', 'Respaldo automático no encontrado');
  await reemplazarBase(ctx, data, 'restaurar respaldo automático', { snapshot: id });
}

/** Días desde el último respaldo (para el recordatorio semanal, §10). */
export async function diasDesdeUltimoRespaldo(db: DatabaseAdapter): Promise<number | null> {
  const last = await getSetting(db, 'respaldo.ultimo');
  if (!last) return null;
  return Math.floor((clock.now().getTime() - new Date(last).getTime()) / 86_400_000);
}

/** Borra físicamente las atenciones eliminadas (lógicamente). */
export async function purgarEliminados(ctx: ServiceContext): Promise<number> {
  assertCan(ctx.actor, 'datos.purgar');
  await autoSnapshot(ctx.db, 'Antes de purgar eliminados');
  return ctx.db.transaction(async (tx) => {
    await tx.run(
      'DELETE FROM atencion_estudios WHERE atencion_id IN (SELECT id FROM atenciones WHERE deleted_at IS NOT NULL)',
    );
    const r = await tx.run('DELETE FROM atenciones WHERE deleted_at IS NOT NULL');
    await registrar(tx, ctx.actor, {
      accion: 'purgar',
      entidad: 'atencion',
      despues: { eliminadas: r.changes },
    });
    return r.changes;
  });
}
