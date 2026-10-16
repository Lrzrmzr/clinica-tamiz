import { consultarBitacora, diffFields, registrar } from '@/core/audit/bitacora';
import { AppError } from '@/core/errors/app-error';
import { createTestDb, type TestDb } from '@/test-utils/db';
import { assertCan, can, type Actor } from './actor';
import { LocalSingleUserProvider } from './auth-provider';
import { ALL_PERMISSIONS } from './permissions';
import { UsuariosRepository } from './usuarios.repository';

describe('LocalSingleUserProvider', () => {
  it('resuelve al administrador local con todos los permisos y el device_id', async () => {
    const t = await createTestDb();
    const actor = await new LocalSingleUserProvider(new UsuariosRepository(t.db)).init();
    expect(actor.id).toBe(t.adminId);
    expect(actor.nombre).toBe('Administrador');
    expect(actor.deviceId).toBe(t.deviceId);
    expect([...actor.permisos].sort()).toEqual([...ALL_PERMISSIONS].sort());
  });
});

describe('assertCan', () => {
  const sinPermisos: Actor = {
    id: 'u',
    nombre: 'Consulta',
    deviceId: 'd',
    permisos: new Set(['reportes.ver']),
  };

  it('permite cuando el actor tiene el permiso', () => {
    expect(can(sinPermisos, 'reportes.ver')).toBe(true);
    expect(() => assertCan(sinPermisos, 'reportes.ver')).not.toThrow();
  });

  it('lanza FORBIDDEN cuando no lo tiene', () => {
    expect(() => assertCan(sinPermisos, 'catalogos.editar')).toThrow(AppError);
    try {
      assertCan(sinPermisos, 'catalogos.editar');
    } catch (e) {
      expect(AppError.is(e, 'FORBIDDEN')).toBe(true);
    }
  });
});

describe('bitácora', () => {
  let t: TestDb;
  let actor: Actor;
  beforeEach(async () => {
    t = await createTestDb();
    actor = await new LocalSingleUserProvider(new UsuariosRepository(t.db)).init();
  });

  it('diffFields conserva solo los campos modificados', () => {
    expect(
      diffFields({ label: 'A', orden: 1, updated_at: 'x' }, { label: 'B', orden: 1, updated_at: 'y' }),
    ).toEqual({ antes: { label: 'A' }, despues: { label: 'B' } });
    expect(diffFields(null, { a: 1 })).toEqual({ antes: null, despues: { a: 1 } });
  });

  it('registra con usuario, dispositivo y motivo, y se consulta con filtros', async () => {
    await t.db.transaction((tx) =>
      registrar(tx, actor, {
        accion: 'editar',
        entidad: 'catalogo_item',
        entidadId: 'i1',
        antes: { label: 'Público' },
        despues: { label: 'Pública' },
        motivo: '  corrección  ',
      }),
    );
    await t.db.transaction((tx) =>
      registrar(tx, actor, { accion: 'crear', entidad: 'pediatra', entidadId: 'p1' }),
    );

    const todas = await consultarBitacora(t.db);
    expect(todas).toHaveLength(2);
    const [entry] = await consultarBitacora(t.db, { entidad: 'catalogo_item', entidadId: 'i1' });
    expect(entry).toMatchObject({
      usuario: 'Administrador',
      accion: 'editar',
      antes: { label: 'Público' },
      despues: { label: 'Pública' },
      motivo: 'corrección',
    });
    const row = await t.db.get<{ device_id: string }>('SELECT device_id FROM bitacora WHERE entidad_id = ?', [
      'i1',
    ]);
    expect(row?.device_id).toBe(t.deviceId);
  });
});
