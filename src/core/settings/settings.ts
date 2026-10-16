import { registrar } from '@/core/audit/bitacora';
import { assertCan } from '@/core/auth/actor';
import type { Db } from '@/core/db/adapter';
import { AppError } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { clock } from '@/core/utils/clock';

/** Parámetros conocidos con su validación (§9.6 Parámetros). */
export const SETTINGS_SCHEMA = {
  'clinica.nombre': { label: 'Nombre de la clínica', validate: (v: string) => v.trim().length > 0 },
  'clinica.direccion': { label: 'Dirección', validate: () => true },
  'clinica.logo': {
    label: 'Logo (data URL)',
    validate: (v: string) => v === '' || v.startsWith('data:image/'),
  },
  'semana.inicio': { label: 'Día de inicio de semana', validate: (v: string) => /^[0-6]$/.test(v) },
  'semana.unir_final_corta': {
    label: 'Unir semana final menor a N días',
    validate: (v: string) => /^[0-6]$/.test(v),
  },
  'folio.siguiente': { label: 'Folio siguiente', validate: (v: string) => /^[1-9]\d*$/.test(v) },
  'validacion.dias_antiguedad': {
    label: 'Días de antigüedad permitidos',
    validate: (v: string) => /^\d+$/.test(v),
  },
  'validacion.salto_folio': { label: 'Salto de folio permitido', validate: (v: string) => /^\d+$/.test(v) },
  'pendientes.sugerir_menor_1_mes': {
    label: 'Sugerir pendientes en < 1 mes',
    validate: (v: string) => /^[01]$/.test(v),
  },
  'respaldo.recordatorio_dias': {
    label: 'Recordatorio de respaldo (días)',
    validate: (v: string) => /^\d+$/.test(v),
  },
  'respaldo.ultimo': { label: 'Último respaldo', validate: () => true },
  'reportes.excel_incluir_conteo': {
    label: 'Incluir CONTEO/PENDIENTE en Excel',
    validate: (v: string) => /^[01]$/.test(v),
  },
  'reportes.excel_indicadores': {
    label: 'Indicadores de estudio en Excel',
    validate: (v: string) => v === 'incluido' || v === 'realizado',
  },
  'seguridad.pin_hash': { label: 'PIN de bloqueo', validate: () => true },
  'seguridad.bloqueo_minutos': {
    label: 'Bloqueo automático (min)',
    validate: (v: string) => /^\d+$/.test(v),
  },
} as const;

export type SettingKey = keyof typeof SETTINGS_SCHEMA | 'device.id' | 'seed.version';

/** Claves que nunca se registran con su valor en bitácora. */
const SECRET_KEYS = new Set<string>(['seguridad.pin_hash']);

export async function getAllSettings(db: Db): Promise<Record<string, string>> {
  const rows = await db.all<{ key: string; value: string }>('SELECT key, value FROM app_settings');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function getSetting(db: Db, key: SettingKey): Promise<string | undefined> {
  return (await db.get<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', [key]))?.value;
}

export async function getNumberSetting(db: Db, key: SettingKey, fallback: number): Promise<number> {
  const v = Number(await getSetting(db, key));
  return Number.isFinite(v) ? v : fallback;
}

/** Escritura sin verificación de permisos: solo para uso interno dentro de otro servicio. */
export async function writeSetting(
  tx: Db,
  ctx: ServiceContext,
  key: SettingKey,
  value: string,
): Promise<void> {
  const before = await getSetting(tx, key);
  if (before === value) return;
  await tx.run(
    `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    [key, value, clock.nowIso(), ctx.actor.id],
  );
  const secret = SECRET_KEYS.has(key);
  await registrar(tx, ctx.actor, {
    accion: 'editar',
    entidad: 'app_settings',
    entidadId: key,
    antes: { value: secret ? '***' : (before ?? null) },
    despues: { value: secret ? '****' : value },
  });
}

/** Actualiza parámetros desde Administración (con permiso y validación). */
export async function updateSettings(
  ctx: ServiceContext,
  changes: Partial<Record<keyof typeof SETTINGS_SCHEMA, string>>,
) {
  assertCan(ctx.actor, 'parametros.editar');
  const issues = Object.entries(changes)
    .filter(([k, v]) => {
      const def = SETTINGS_SCHEMA[k as keyof typeof SETTINGS_SCHEMA];
      return !def || v === undefined || !def.validate(v);
    })
    .map(([k]) => ({ field: k, message: 'Valor inválido' }));
  if (issues.length) throw new AppError('VALIDATION', 'Revisa los parámetros marcados', issues);

  await ctx.db.transaction(async (tx) => {
    for (const [k, v] of Object.entries(changes)) await writeSetting(tx, ctx, k as SettingKey, v!);
  });
}
