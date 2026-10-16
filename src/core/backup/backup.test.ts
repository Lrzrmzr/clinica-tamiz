import { consultarBitacora } from '@/core/audit/bitacora';
import { fullActor } from '@/core/auth/actor';
import { AppError } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { establecerPin, pinActivo, quitarPin, verificarPin } from '@/core/security/pin';
import { getSetting } from '@/core/settings/settings';
import { crearItem } from '@/features/catalogos/catalogos-sistema.service';
import { createTestDb, insertAtencionRaw, type TestDb } from '@/test-utils/db';
import {
  autoSnapshot,
  crearRespaldo,
  purgarEliminados,
  restaurarRespaldo,
  restaurarSnapshot,
} from './backup.service';
import { exportarConfiguracion, importarConfiguracion } from './config-transfer';
import { decryptPayload, encryptPayload, readHeader } from './crypto';
import { MemorySnapshotStore, snapshots } from './snapshots';

const meta = { createdAt: 'x', schemaVersion: 1, device: 'd', kind: 'database' as const };
const is = (code: AppError['code']) => (e: unknown) => AppError.is(e, code);

let t: TestDb;
let ctx: ServiceContext;
beforeEach(async () => {
  snapshots.register(new MemorySnapshotStore());
  t = await createTestDb();
  ctx = { db: t.db, actor: fullActor(t.adminId, t.deviceId) };
});

describe('cifrado de respaldos', () => {
  it('cifra y descifra; contraseña incorrecta o encabezado alterado fallan', async () => {
    const data = new TextEncoder().encode('datos sensibles');
    const file = await encryptPayload(data, 'contraseña-segura', meta, 1000);
    expect(new TextDecoder().decode(file).includes('datos sensibles')).toBe(false);
    expect((await decryptPayload(file, 'contraseña-segura')).payload).toEqual(data);
    await expect(decryptPayload(file, 'otra-contraseña')).rejects.toSatisfy(is('BACKUP'));
    const tampered = file.slice();
    tampered[20] = tampered[20]! ^ 1;
    await expect(decryptPayload(tampered, 'contraseña-segura')).rejects.toSatisfy(is('BACKUP'));
  });

  it('rechaza contraseñas cortas y archivos ajenos', async () => {
    await expect(encryptPayload(new Uint8Array(1), 'corta', meta)).rejects.toSatisfy(is('VALIDATION'));
    expect(() => readHeader(new TextEncoder().encode('PK\x03\x04 no soy respaldo'))).toThrow(
      /no es un respaldo/,
    );
  });
});

describe('respaldo y restauración', () => {
  it('restaurar en "otro teléfono" recupera todo y conserva el device_id local', async () => {
    await insertAtencionRaw(t, { folio: 1 }, { CARDIO: 'realizado' });
    const file = await crearRespaldo(ctx, 'clave-de-prueba');
    expect(await getSetting(t.db, 'respaldo.ultimo')).toBeTruthy();

    const otro = await createTestDb();
    const ctxOtro = { db: otro.db, actor: fullActor(otro.adminId, otro.deviceId) };
    await restaurarRespaldo(ctxOtro, file, 'clave-de-prueba');
    expect((await otro.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM atenciones'))!.n).toBe(1);
    expect(await getSetting(otro.db, 'device.id')).toBe(otro.deviceId);
    expect(await consultarBitacora(otro.db, { accion: 'respaldo_restaurar' })).toHaveLength(1);
    // Se creó un respaldo automático antes de restaurar
    expect(await snapshots.get().list()).toHaveLength(1);
  }, 20_000);

  it('una contraseña incorrecta no altera la base', async () => {
    const file = await crearRespaldo(ctx, 'clave-de-prueba');
    await insertAtencionRaw(t, { folio: 7 });
    await expect(restaurarRespaldo(ctx, file, 'equivocada!')).rejects.toSatisfy(is('BACKUP'));
    expect((await t.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM atenciones'))!.n).toBe(1);
  }, 20_000);

  it('restaura un respaldo automático y conserva solo los últimos 5', async () => {
    const s = await autoSnapshot(t.db, 'prueba');
    await insertAtencionRaw(t, { folio: 1 });
    await restaurarSnapshot(ctx, s.id);
    expect((await t.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM atenciones'))!.n).toBe(0);
    for (let i = 0; i < 6; i++) await autoSnapshot(t.db, `s${i}`);
    expect(await snapshots.get().list()).toHaveLength(5);
  });

  it('purga solo las atenciones eliminadas', async () => {
    await insertAtencionRaw(t, { folio: 1, deleted_at: '2026-10-01' }, { CARDIO: 'realizado' });
    await insertAtencionRaw(t, { folio: 2 });
    expect(await purgarEliminados(ctx)).toBe(1);
    expect((await t.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM atenciones'))!.n).toBe(1);
  });
});

describe('exportar / importar configuración', () => {
  it('reproduce los catálogos en otra base sin datos de pacientes', async () => {
    await crearItem(ctx, 'escolaridad', { code: 'BACH', label: 'Bachillerato' }, 'nuevo nivel');
    await insertAtencionRaw(t, { folio: 1, contacto: '5512345678' });
    const config = await exportarConfiguracion(t.db);
    const json = JSON.stringify(config);
    expect(json).not.toContain('5512345678');
    expect(json).not.toContain(t.deviceId);

    const otro = await createTestDb();
    const r = await importarConfiguracion(
      { db: otro.db, actor: fullActor(otro.adminId, otro.deviceId) },
      JSON.parse(json),
    );
    expect(r.catalogoItems).toBe(22);
    expect(
      await otro.db.get("SELECT label FROM catalogo_items WHERE catalogo = 'escolaridad' AND code = 'BACH'"),
    ).toEqual({
      label: 'Bachillerato',
    });
    expect((await otro.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM atenciones'))!.n).toBe(0);
    // Idempotente: no duplica
    await importarConfiguracion(
      { db: otro.db, actor: fullActor(otro.adminId, otro.deviceId) },
      JSON.parse(json),
    );
    expect((await otro.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM pediatras'))!.n).toBe(63);
  });

  it('rechaza archivos que no son configuración', async () => {
    await expect(importarConfiguracion(ctx, { hola: 1 })).rejects.toSatisfy(is('IMPORT'));
  });
});

describe('PIN de bloqueo', () => {
  it('activa, verifica, cambia (pidiendo el actual) y quita el PIN', async () => {
    expect(await pinActivo(t.db)).toBe(false);
    await expect(establecerPin(ctx, '12')).rejects.toSatisfy(is('VALIDATION'));
    await establecerPin(ctx, '1234');
    expect(await getSetting(t.db, 'seguridad.pin_hash')).toMatch(/^pbkdf2\$/);
    expect(await verificarPin(t.db, '1234')).toBe(true);
    expect(await verificarPin(t.db, '0000')).toBe(false);
    await expect(establecerPin(ctx, '5678', '0000')).rejects.toSatisfy(is('FORBIDDEN'));
    await establecerPin(ctx, '5678', '1234');
    await quitarPin(ctx, '5678');
    expect(await pinActivo(t.db)).toBe(false);
    // La bitácora nunca guarda el hash
    const logs = await consultarBitacora(t.db, { entidad: 'app_settings' });
    expect(JSON.stringify(logs)).not.toMatch(/pbkdf2/);
  });
});
