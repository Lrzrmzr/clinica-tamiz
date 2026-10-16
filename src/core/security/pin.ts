import { registrar } from '@/core/audit/bitacora';
import type { Db } from '@/core/db/adapter';
import { AppError } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { getSetting, writeSetting } from '@/core/settings/settings';

/**
 * PIN de bloqueo del dispositivo (§10). NO es un login: protege la app si
 * otra persona toma el teléfono, sin identificar usuarios (§9.1).
 * Se guarda como "pbkdf2$iteraciones$salt$hash" (nunca el PIN).
 */
const ITERATIONS = 150_000;
const hex = (b: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (s: string) => new Uint8Array(s.match(/../g)!.map((h) => parseInt(h, 16)));

async function derive(pin: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    key,
    256,
  );
  return hex(bits);
}

export async function hashPin(pin: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERATIONS}$${hex(salt)}$${await derive(pin, salt, ITERATIONS)}`;
}

export async function verifyPinHash(pin: string, stored: string): Promise<boolean> {
  const [alg, iter, salt, hash] = stored.split('$');
  if (alg !== 'pbkdf2' || !iter || !salt || !hash) return false;
  const candidate = await derive(pin, unhex(salt), Number(iter));
  // Comparación en tiempo constante.
  let diff = candidate.length ^ hash.length;
  for (let i = 0; i < Math.min(candidate.length, hash.length); i++)
    diff |= candidate.charCodeAt(i) ^ hash.charCodeAt(i);
  return diff === 0;
}

export async function pinActivo(db: Db): Promise<boolean> {
  return !!(await getSetting(db, 'seguridad.pin_hash'));
}

export async function verificarPin(db: Db, pin: string): Promise<boolean> {
  const stored = await getSetting(db, 'seguridad.pin_hash');
  return stored ? verifyPinHash(pin, stored) : true;
}

/** Activa o cambia el PIN (4 a 8 dígitos). Si ya había uno, exige el actual. */
export async function establecerPin(ctx: ServiceContext, nuevo: string, actual?: string) {
  if (!/^\d{4,8}$/.test(nuevo)) throw new AppError('VALIDATION', 'El PIN debe tener de 4 a 8 dígitos');
  if ((await pinActivo(ctx.db)) && !(await verificarPin(ctx.db, actual ?? ''))) {
    throw new AppError('FORBIDDEN', 'El PIN actual no es correcto');
  }
  const hash = await hashPin(nuevo);
  await ctx.db.transaction(async (tx) => {
    await writeSetting(tx, ctx, 'seguridad.pin_hash', hash);
    await registrar(tx, ctx.actor, {
      accion: 'editar',
      entidad: 'app_settings',
      entidadId: 'seguridad.pin',
      despues: { activo: true },
    });
  });
}

export async function quitarPin(ctx: ServiceContext, actual: string) {
  if (!(await verificarPin(ctx.db, actual))) throw new AppError('FORBIDDEN', 'El PIN actual no es correcto');
  await ctx.db.transaction(async (tx) => {
    await tx.run("DELETE FROM app_settings WHERE key = 'seguridad.pin_hash'");
    await registrar(tx, ctx.actor, {
      accion: 'editar',
      entidad: 'app_settings',
      entidadId: 'seguridad.pin',
      despues: { activo: false },
    });
  });
}
