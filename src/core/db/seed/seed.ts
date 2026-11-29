import type { DatabaseAdapter, SqlExecutor } from '../adapter';
import { ALL_PERMISSIONS, PERMISSIONS, isPermission } from '@/core/auth/permissions';
import { clock } from '@/core/utils/clock';
import { newId } from '@/core/utils/ids';
import { normalizePersonName, normalizeText } from '@/core/utils/normalize';
import seedFicticio from './catalogos-seed.json';
import type { SeedFile } from './seed-types';

/**
 * El catálogo real de la clínica (nombres de pediatras) no se versiona:
 * `catalogos-seed.real.json` está ignorado por git. Si existe al compilar, la
 * app lo usa; si no, o en pruebas, se usa el seed versionado con pediatras
 * ficticios.
 */
const seedLocal = Object.values(
  import.meta.glob<{ default: unknown }>('./catalogos-seed.real.json', { eager: true }),
)[0]?.default;

export const DEFAULT_SEED = (import.meta.env.MODE !== 'test' && seedLocal
  ? seedLocal
  : seedFicticio) as unknown as SeedFile;

/** Valor de `import_aliases.valor_id` que indica "descartar el dato" (p. ej. pediatra `D`). */
export const ALIAS_DESCARTAR = '__DESCARTAR__';

const ESPECIALES: Record<string, 'NO_RECUERDA' | 'CLINICA'> = { NR: 'NO_RECUERDA', CLIN: 'CLINICA' };

export const DEFAULT_SETTINGS: Record<string, string> = {
  'clinica.nombre': 'Clínica de Tamiz Neonatal',
  'clinica.direccion': '',
  'clinica.logo': '',
  'reportes.excel_incluir_conteo': '1',
  'reportes.excel_indicadores': 'incluido',
  'seguridad.bloqueo_minutos': '5',
};

export interface SeedResult {
  seeded: boolean;
  adminId: string;
  deviceId: string;
}

/**
 * Carga el estado inicial en una base recién migrada: identidad (administrador
 * local, rol ADMIN con todos los permisos), catálogos, pediatras, alias del
 * importador y parámetros. Es idempotente: si el administrador ya existe no
 * hace nada.
 */
export async function seedDatabase(db: DatabaseAdapter, seed: SeedFile = DEFAULT_SEED): Promise<SeedResult> {
  const existing = await db.get<{ id: string }>('SELECT id FROM usuarios WHERE es_sistema = 1 LIMIT 1');
  if (existing) {
    const device = await db.get<{ value: string }>("SELECT value FROM app_settings WHERE key = 'device.id'");
    return { seeded: false, adminId: existing.id, deviceId: device?.value ?? '' };
  }

  return db.transaction(async (tx) => {
    const now = clock.nowIso();
    const adminId = await seedIdentidad(tx, seed, now);
    const audit = [now, adminId, now, adminId] as const;

    await seedCatalogosSistema(tx, seed, audit);
    const estudioIds = await seedEstudios(tx, seed, audit);
    await seedPaquetes(tx, seed, estudioIds, audit);
    await seedMedios(tx, seed, audit);
    await seedPediatras(tx, seed, audit);

    const deviceId = newId();
    const settings: Record<string, string> = {
      ...DEFAULT_SETTINGS,
      ...seed.parametros_default,
      'device.id': deviceId,
      'seed.version': String(seed._meta.version),
    };
    for (const [key, value] of Object.entries(settings)) {
      await tx.run('INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)', [
        key,
        value,
        now,
        adminId,
      ]);
    }
    return { seeded: true, adminId, deviceId };
  });
}

type Audit = readonly [string, string, string, string];

async function seedIdentidad(tx: SqlExecutor, seed: SeedFile, now: string): Promise<string> {
  for (const [code, p] of Object.entries(PERMISSIONS)) {
    await tx.run('INSERT INTO permisos (code, modulo, descripcion) VALUES (?, ?, ?)', [
      code,
      p.modulo,
      p.descripcion,
    ]);
  }

  const admin = seed.identidad_seed.usuarios.find((u) => u.es_sistema);
  if (!admin) throw new Error('El seed no define un usuario de sistema');
  const adminId = newId();
  await tx.run(
    'INSERT INTO usuarios (id, nombre, es_sistema, active, created_at, updated_at) VALUES (?, ?, 1, 1, ?, ?)',
    [adminId, admin.nombre, now, now],
  );

  for (const rol of seed.identidad_seed.roles) {
    const rolId = newId();
    await tx.run('INSERT INTO roles (id, code, nombre, es_sistema) VALUES (?, ?, ?, ?)', [
      rolId,
      rol.code,
      rol.nombre,
      rol.es_sistema ? 1 : 0,
    ]);
    const permisos = rol.permisos === '*' ? ALL_PERMISSIONS : rol.permisos.filter(isPermission);
    for (const p of permisos) {
      await tx.run('INSERT INTO rol_permisos (rol_id, permiso_code) VALUES (?, ?)', [rolId, p]);
    }
    if (rol.code === 'ADMIN') {
      await tx.run('INSERT INTO usuario_roles (usuario_id, rol_id) VALUES (?, ?)', [adminId, rolId]);
    }
  }
  return adminId;
}

async function insertAliases(tx: SqlExecutor, campo: string, aliases: readonly string[], valorId: string) {
  for (const alias of aliases) {
    await tx.run('INSERT OR IGNORE INTO import_aliases (campo, alias_norm, valor_id) VALUES (?, ?, ?)', [
      campo,
      normalizeText(alias),
      valorId,
    ]);
  }
}

async function seedCatalogosSistema(tx: SqlExecutor, seed: SeedFile, audit: Audit) {
  for (const [key, cat] of Object.entries(seed.catalogos_sistema)) {
    await tx.run('INSERT INTO catalogos (key, nombre, proteccion, permite_agregar) VALUES (?, ?, ?, ?)', [
      key,
      cat.nombre,
      cat.proteccion,
      cat.permite_agregar ? 1 : 0,
    ]);
    for (const [i, item] of cat.items.entries()) {
      const id = newId();
      await tx.run(
        `INSERT INTO catalogo_items
          (id, catalogo, code, label, export_label, sort_order, active, solo_historico, sistema,
           created_at, created_by, updated_at, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          key,
          item.code,
          item.label,
          item.export_label ?? null,
          item.orden ?? i + 1,
          item.soloHistorico ? 1 : 0,
          item.sistema ? 1 : 0,
          ...audit,
        ],
      );
      await insertAliases(tx, key, [...item.aliases, item.label, item.code], id);
    }
  }
}

async function seedEstudios(tx: SqlExecutor, seed: SeedFile, audit: Audit): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const [i, e] of seed.catalogos_editables.estudios.entries()) {
    const id = newId();
    ids.set(e.code, id);
    await tx.run(
      `INSERT INTO estudios (id, code, label, grupo, excel_col, sort_order, active,
         created_at, created_by, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      [id, e.code, e.label, e.grupo ?? null, e.columna_excel, i + 1, ...audit],
    );
    await insertAliases(tx, 'estudio', [...e.aliases, e.label], id);
  }
  return ids;
}

async function seedPaquetes(tx: SqlExecutor, seed: SeedFile, estudioIds: Map<string, string>, audit: Audit) {
  for (const [i, p] of seed.catalogos_editables.paquetes.entries()) {
    const id = newId();
    await tx.run(
      `INSERT INTO paquetes (id, code, label, export_label, seleccion_libre, sort_order, active,
         created_at, created_by, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      [
        id,
        p.code,
        p.label,
        p.seleccion_libre ? null : (p.aliases[0] ?? null),
        p.seleccion_libre ? 1 : 0,
        i + 1,
        ...audit,
      ],
    );
    for (const code of p.estudios) {
      const estudioId = estudioIds.get(code);
      if (!estudioId) throw new Error(`Paquete ${p.code}: estudio desconocido ${code}`);
      await tx.run('INSERT INTO paquete_estudios (paquete_id, estudio_id) VALUES (?, ?)', [id, estudioId]);
    }
    await insertAliases(tx, 'paquete', [...p.aliases, p.label], id);
  }
}

async function seedMedios(tx: SqlExecutor, seed: SeedFile, audit: Audit) {
  for (const [i, m] of seed.catalogos_editables.medios_referencia.entries()) {
    const id = newId();
    await tx.run(
      `INSERT INTO medios_referencia (id, code, label, export_label, requiere_pediatra, requiere_texto,
         sort_order, active, created_at, created_by, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      [
        id,
        m.code,
        m.label,
        m.aliases[0] ?? normalizeText(m.label),
        m.requiere_pediatra ? 1 : 0,
        m.code === 'OTRO' ? 1 : 0,
        i + 1,
        ...audit,
      ],
    );
    await insertAliases(tx, 'medio', [...m.aliases, m.label], id);
  }
}

async function seedPediatras(tx: SqlExecutor, seed: SeedFile, audit: Audit) {
  const insert = (
    id: string,
    titulo: string | null,
    nombre: string,
    especial: string | null,
    notas: string | null,
  ) =>
    tx.run(
      `INSERT INTO pediatras (id, titulo, nombre, nombre_norm, especial, notas, active,
         created_at, created_by, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      [id, titulo, nombre, normalizePersonName(nombre), especial, notas, ...audit],
    );

  for (const p of seed.maestro_dinamico.pediatras) {
    const id = newId();
    await insert(id, p.titulo, p.nombre, null, p.revisar ? `Revisar: ${p.revisar}` : null);
    const canonical = `${p.titulo} ${p.nombre}`;
    await insertAliases(tx, 'pediatra', [...p.aliases, canonical], id);
  }

  for (const v of seed.maestro_dinamico.pediatra_valores_especiales) {
    const especial = ESPECIALES[v.code];
    if (!especial) {
      await insertAliases(tx, 'pediatra', v.aliases, ALIAS_DESCARTAR);
      continue;
    }
    const id = newId();
    await insert(id, null, v.label, especial, null);
    await insertAliases(tx, 'pediatra', [...v.aliases, v.label], id);
  }
}
