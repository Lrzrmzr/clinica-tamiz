import { ALL_PERMISSIONS } from '@/core/auth/permissions';
import { codeId, createTestDb, itemId, type TestDb } from '@/test-utils/db';
import { seedDatabase, DEFAULT_SEED } from './seed/seed';

const count = async (t: TestDb, sql: string, params: (string | number)[] = []) =>
  (await t.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM (${sql})`, params))!.n;

describe('migración 001 + seed', () => {
  let t: TestDb;
  beforeEach(async () => {
    t = await createTestDb();
  });

  it('crea el administrador local con todos los permisos', async () => {
    const admin = await t.db.get<{ nombre: string; es_sistema: number }>(
      'SELECT nombre, es_sistema FROM usuarios WHERE id = ?',
      [t.adminId],
    );
    expect(admin).toEqual({ nombre: 'Administrador', es_sistema: 1 });
    const permisos = await t.db.all<{ permiso_code: string }>(
      `SELECT rp.permiso_code FROM usuario_roles ur JOIN rol_permisos rp ON rp.rol_id = ur.rol_id
       WHERE ur.usuario_id = ?`,
      [t.adminId],
    );
    expect(permisos.map((p) => p.permiso_code).sort()).toEqual([...ALL_PERMISSIONS].sort());
  });

  it('el catálogo de permisos del código coincide con el del JSON', () => {
    const json = Object.values(
      (DEFAULT_SEED as unknown as { identidad_seed: { permisos: Record<string, string[]> } }).identidad_seed
        .permisos,
    ).flat();
    expect([...json].sort()).toEqual([...ALL_PERMISSIONS].sort());
  });

  it('carga catálogos, estudios, paquetes, medios y pediatras', async () => {
    expect(await count(t, 'SELECT 1 FROM catalogos')).toBe(5);
    expect(await count(t, "SELECT 1 FROM catalogo_items WHERE catalogo = 'escolaridad'")).toBe(9);
    expect(await count(t, 'SELECT 1 FROM estudios')).toBe(7);
    expect(await count(t, 'SELECT 1 FROM paquetes')).toBe(6);
    expect(await count(t, 'SELECT 1 FROM medios_referencia')).toBe(10);
    expect(await count(t, 'SELECT 1 FROM pediatras WHERE especial IS NULL')).toBe(61);
    expect(await count(t, 'SELECT 1 FROM pediatras WHERE especial IS NOT NULL')).toBe(2);
  });

  it('la composición de Paquete 4 es Cardio, Auditivo, Visual y Cadera', async () => {
    const rows = await t.db.all<{ code: string }>(
      `SELECT e.code FROM paquete_estudios pe JOIN paquetes p ON p.id = pe.paquete_id
       JOIN estudios e ON e.id = pe.estudio_id WHERE p.code = 'PAQ4' ORDER BY e.sort_order`,
    );
    expect(rows.map((r) => r.code)).toEqual(['CARDIO', 'AUDI', 'VISUAL', 'CADERA']);
  });

  it('registra alias normalizados para el importador', async () => {
    const medrano = await t.db.get<{ nombre: string }>(
      `SELECT p.nombre FROM import_aliases a JOIN pediatras p ON p.id = a.valor_id
       WHERE a.campo = 'pediatra' AND a.alias_norm = 'DR SERGIO MEDRANO'`,
    );
    expect(medrano?.nombre).toBe('Sergio Octavio Medrano');
    const paq = await t.db.get<{ code: string }>(
      `SELECT p.code FROM import_aliases a JOIN paquetes p ON p.id = a.valor_id
       WHERE a.campo = 'paquete' AND a.alias_norm = 'PAQUETE 4 + MA'`,
    );
    expect(paq?.code).toBe('PAQ4MA');
  });

  it('guarda device_id y parámetros por defecto', async () => {
    const s = await t.db.all<{ key: string; value: string }>('SELECT key, value FROM app_settings');
    const map = Object.fromEntries(s.map((r) => [r.key, r.value]));
    expect(map['device.id']).toBe(t.deviceId);
    expect(map['semana.inicio']).toBe('6');
    expect(map['folio.siguiente']).toBe('3359');
  });

  it('es idempotente', async () => {
    const again = await seedDatabase(t.db);
    expect(again).toEqual({ seeded: false, adminId: t.adminId, deviceId: t.deviceId });
    expect(await count(t, 'SELECT 1 FROM usuarios')).toBe(1);
  });
});

describe('integridad del esquema', () => {
  let t: TestDb;
  beforeEach(async () => {
    t = await createTestDb();
  });

  async function insertAtencion(overrides: Record<string, string> = {}) {
    const v = {
      genero_id: await itemId(t.db, 'genero', 'M'),
      rango_edad_id: await itemId(t.db, 'rango_edad_paciente', '1_3M'),
      madre_rango_edad_id: await itemId(t.db, 'rango_edad_padres', 'GT30'),
      madre_escolaridad_id: await itemId(t.db, 'escolaridad', 'LIC'),
      padre_rango_edad_id: await itemId(t.db, 'rango_edad_padres', 'ND'),
      padre_escolaridad_id: await itemId(t.db, 'escolaridad', 'ND'),
      institucion_id: await itemId(t.db, 'institucion', 'PRIV'),
      paquete_id: await codeId(t.db, 'paquetes', 'PAQ4'),
      medio_referencia_id: await codeId(t.db, 'medios_referencia', 'FB'),
      ...overrides,
    };
    const cols = Object.keys(v);
    const now = '2026-10-15T00:00:00.000Z';
    await t.db.run(
      `INSERT INTO atenciones (id, folio, fecha, device_id, created_at, created_by, updated_at, updated_by, ${cols.join(', ')})
       VALUES ('a1', 1, '2026-10-15', 'dev', ?, ?, ?, ?, ${cols.map(() => '?').join(', ')})`,
      [now, t.adminId, now, t.adminId, ...Object.values(v)],
    );
  }

  it('acepta una atención válida', async () => {
    await expect(insertAtencion()).resolves.toBeUndefined();
  });

  it('la FK compuesta rechaza un ítem del catálogo equivocado', async () => {
    const escolaridad = await itemId(t.db, 'escolaridad', 'LIC');
    await expect(insertAtencion({ genero_id: escolaridad })).rejects.toThrow(/FOREIGN KEY/);
    const genero = await itemId(t.db, 'genero', 'F');
    await expect(insertAtencion({ padre_escolaridad_id: genero })).rejects.toThrow(/FOREIGN KEY/);
  });

  it('impide cambiar el código de un ítem', async () => {
    await expect(
      t.db.run("UPDATE catalogo_items SET code = 'X' WHERE catalogo = 'genero' AND code = 'M'"),
    ).rejects.toThrow(/CODIGO_INMUTABLE/);
    await expect(t.db.run("UPDATE paquetes SET code = 'X' WHERE code = 'PAQ4'")).rejects.toThrow(
      /CODIGO_INMUTABLE/,
    );
  });

  it('valida el formato del contacto', async () => {
    await expect(insertAtencion({ contacto: '55123' })).rejects.toThrow(/CHECK/);
    await expect(insertAtencion({ contacto: '55123456ab' })).rejects.toThrow(/CHECK/);
  });
});
