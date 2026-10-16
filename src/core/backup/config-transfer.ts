import { z } from 'zod';
import { registrar } from '@/core/audit/bitacora';
import { assertCan } from '@/core/auth/actor';
import type { Db, SqlExecutor } from '@/core/db/adapter';
import { AppError } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { clock } from '@/core/utils/clock';
import { newId } from '@/core/utils/ids';
import { autoSnapshot } from './backup.service';

/**
 * Exportar/importar configuración (§9.6 Datos): catálogos, pediatras, alias y
 * parámetros en JSON, sin datos de pacientes. Sirve para llevar la
 * configuración a otro dispositivo o revertir un cambio de catálogos.
 * Las referencias entre tablas viajan por código, no por id.
 */
const FORMAT = 'clinica-tamiz/config';
const VERSION = 1;

/** Parámetros que pertenecen al dispositivo y nunca se exportan. */
const NO_EXPORTAR = new Set(['device.id', 'seed.version', 'seguridad.pin_hash', 'respaldo.ultimo']);

const configSchema = z.object({
  format: z.literal(FORMAT),
  version: z.literal(VERSION),
  exportedAt: z.string(),
  catalogos: z.array(
    z.object({
      key: z.string(),
      items: z.array(
        z.object({
          code: z.string(),
          label: z.string(),
          export_label: z.string().nullable(),
          sort_order: z.number(),
          active: z.number(),
          solo_historico: z.number(),
          sistema: z.number(),
        }),
      ),
    }),
  ),
  estudios: z.array(
    z.object({
      code: z.string(),
      label: z.string(),
      grupo: z.string().nullable(),
      excel_col: z.string(),
      sort_order: z.number(),
      active: z.number(),
    }),
  ),
  paquetes: z.array(
    z.object({
      code: z.string(),
      label: z.string(),
      export_label: z.string().nullable(),
      seleccion_libre: z.number(),
      sort_order: z.number(),
      active: z.number(),
      solo_historico: z.number(),
      estudios: z.array(z.string()),
    }),
  ),
  medios: z.array(
    z.object({
      code: z.string(),
      label: z.string(),
      export_label: z.string().nullable(),
      requiere_pediatra: z.number(),
      requiere_texto: z.number(),
      sort_order: z.number(),
      active: z.number(),
    }),
  ),
  pediatras: z.array(
    z.object({
      titulo: z.string().nullable(),
      nombre: z.string(),
      nombre_norm: z.string(),
      especial: z.string().nullable(),
      telefono: z.string().nullable(),
      notas: z.string().nullable(),
      active: z.number(),
    }),
  ),
  /** Alias con el valor referido por clave natural: "catalogo:code", "paquete:code", "pediatra:nombre_norm"… */
  aliases: z.array(z.object({ campo: z.string(), alias_norm: z.string(), ref: z.string() })),
  settings: z.record(z.string()),
});
export type ConfigFile = z.infer<typeof configSchema>;

export async function exportarConfiguracion(db: Db): Promise<ConfigFile> {
  const keys = await db.all<{ key: string }>('SELECT key FROM catalogos');
  const catalogos = [];
  for (const { key } of keys) {
    catalogos.push({
      key,
      items: await db.all<ConfigFile['catalogos'][number]['items'][number]>(
        `SELECT code, label, export_label, sort_order, active, solo_historico, sistema
           FROM catalogo_items WHERE catalogo = ? ORDER BY sort_order`,
        [key],
      ),
    });
  }
  const estudios = await db.all<ConfigFile['estudios'][number]>(
    'SELECT code, label, grupo, excel_col, sort_order, active FROM estudios ORDER BY sort_order',
  );
  const paquetesRows = await db.all<Omit<ConfigFile['paquetes'][number], 'estudios'> & { id: string }>(
    'SELECT id, code, label, export_label, seleccion_libre, sort_order, active, solo_historico FROM paquetes ORDER BY sort_order',
  );
  const comp = await db.all<{ paquete_id: string; code: string }>(
    'SELECT pe.paquete_id, e.code FROM paquete_estudios pe JOIN estudios e ON e.id = pe.estudio_id ORDER BY e.sort_order',
  );
  const paquetes = paquetesRows.map(({ id, ...p }) => ({
    ...p,
    estudios: comp.filter((c) => c.paquete_id === id).map((c) => c.code),
  }));
  const medios = await db.all<ConfigFile['medios'][number]>(
    `SELECT code, label, export_label, requiere_pediatra, requiere_texto, sort_order, active FROM medios_referencia ORDER BY sort_order`,
  );
  const pediatras = await db.all<ConfigFile['pediatras'][number]>(
    `SELECT titulo, nombre, nombre_norm, especial, telefono, notas, active FROM pediatras WHERE fusionado_en IS NULL ORDER BY nombre_norm`,
  );
  const aliases = await db.all<{ campo: string; alias_norm: string; ref: string }>(
    `SELECT a.campo, a.alias_norm,
            COALESCE(ci.catalogo || ':' || ci.code, 'paquete:' || p.code, 'medio:' || m.code, 'estudio:' || e.code,
                     'pediatra:' || COALESCE(pd.especial, pd.nombre_norm), a.valor_id) AS ref
       FROM import_aliases a
       LEFT JOIN catalogo_items ci ON ci.id = a.valor_id
       LEFT JOIN paquetes p ON p.id = a.valor_id
       LEFT JOIN medios_referencia m ON m.id = a.valor_id
       LEFT JOIN estudios e ON e.id = a.valor_id
       LEFT JOIN pediatras pd ON pd.id = COALESCE((SELECT fusionado_en FROM pediatras WHERE id = a.valor_id), a.valor_id)`,
  );
  const settingsRows = await db.all<{ key: string; value: string }>('SELECT key, value FROM app_settings');
  const settings = Object.fromEntries(
    settingsRows.filter((s) => !NO_EXPORTAR.has(s.key)).map((s) => [s.key, s.value]),
  );
  return {
    format: FORMAT,
    version: VERSION,
    exportedAt: clock.nowIso(),
    catalogos,
    estudios,
    paquetes,
    medios,
    pediatras,
    aliases,
    settings,
  };
}

async function upsertByCode(
  tx: SqlExecutor,
  table: string,
  where: string,
  whereParams: (string | number)[],
  values: Record<string, string | number | null>,
  audit: { now: string; actor: string },
): Promise<string> {
  const existing = await tx.get<{ id: string }>(`SELECT id FROM ${table} WHERE ${where}`, whereParams);
  if (existing) {
    const entries = Object.entries(values);
    await tx.run(
      `UPDATE ${table} SET ${entries.map(([k]) => `${k} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`,
      [...entries.map(([, v]) => v), audit.now, audit.actor, existing.id],
    );
    return existing.id;
  }
  const id = newId();
  const all = {
    id,
    ...values,
    created_at: audit.now,
    created_by: audit.actor,
    updated_at: audit.now,
    updated_by: audit.actor,
  };
  await tx.run(
    `INSERT INTO ${table} (${Object.keys(all).join(', ')}) VALUES (${Object.keys(all)
      .map(() => '?')
      .join(', ')})`,
    Object.values(all),
  );
  return id;
}

export interface ImportConfigResult {
  catalogoItems: number;
  estudios: number;
  paquetes: number;
  medios: number;
  pediatras: number;
  aliases: number;
  settings: number;
}

/**
 * Importa una configuración: crea o actualiza por clave natural, nunca borra
 * (lo que no viene en el archivo se conserva). Hace un respaldo automático antes.
 */
export async function importarConfiguracion(ctx: ServiceContext, raw: unknown): Promise<ImportConfigResult> {
  assertCan(ctx.actor, 'catalogos.editar_protegidos');
  assertCan(ctx.actor, 'parametros.editar');
  const parsed = configSchema.safeParse(raw);
  if (!parsed.success) throw new AppError('IMPORT', 'El archivo no es una configuración válida de esta app');
  const c = parsed.data;
  await autoSnapshot(ctx.db, 'Antes de importar configuración');

  return ctx.db.transaction(async (tx) => {
    const audit = { now: clock.nowIso(), actor: ctx.actor.id };
    const r: ImportConfigResult = {
      catalogoItems: 0,
      estudios: 0,
      paquetes: 0,
      medios: 0,
      pediatras: 0,
      aliases: 0,
      settings: 0,
    };
    const refs = new Map<string, string>();

    for (const cat of c.catalogos) {
      if (!(await tx.get('SELECT 1 FROM catalogos WHERE key = ?', [cat.key]))) continue;
      for (const it of cat.items) {
        const id = await upsertByCode(
          tx,
          'catalogo_items',
          'catalogo = ? AND code = ?',
          [cat.key, it.code],
          { catalogo: cat.key, ...it },
          audit,
        );
        refs.set(`${cat.key}:${it.code}`, id);
        r.catalogoItems++;
      }
    }
    const estudioIds = new Map<string, string>();
    for (const e of c.estudios) {
      const id = await upsertByCode(tx, 'estudios', 'code = ?', [e.code], e, audit);
      estudioIds.set(e.code, id);
      refs.set(`estudio:${e.code}`, id);
      r.estudios++;
    }
    for (const { estudios, ...p } of c.paquetes) {
      const id = await upsertByCode(tx, 'paquetes', 'code = ?', [p.code], p, audit);
      await tx.run('DELETE FROM paquete_estudios WHERE paquete_id = ?', [id]);
      for (const code of estudios) {
        const eid = estudioIds.get(code);
        if (eid)
          await tx.run('INSERT INTO paquete_estudios (paquete_id, estudio_id) VALUES (?, ?)', [id, eid]);
      }
      refs.set(`paquete:${p.code}`, id);
      r.paquetes++;
    }
    for (const m of c.medios) {
      refs.set(
        `medio:${m.code}`,
        await upsertByCode(tx, 'medios_referencia', 'code = ?', [m.code], m, audit),
      );
      r.medios++;
    }
    for (const p of c.pediatras) {
      const id = p.especial
        ? await upsertByCode(tx, 'pediatras', 'especial = ?', [p.especial], p, audit)
        : await upsertByCode(
            tx,
            'pediatras',
            'nombre_norm = ? AND especial IS NULL AND fusionado_en IS NULL',
            [p.nombre_norm],
            p,
            audit,
          );
      refs.set(`pediatra:${p.especial ?? p.nombre_norm}`, id);
      r.pediatras++;
    }
    for (const a of c.aliases) {
      const id = a.ref === '__DESCARTAR__' ? a.ref : refs.get(a.ref);
      if (!id) continue;
      await tx.run(
        `INSERT INTO import_aliases (campo, alias_norm, valor_id) VALUES (?, ?, ?)
         ON CONFLICT(campo, alias_norm) DO UPDATE SET valor_id = excluded.valor_id`,
        [a.campo, a.alias_norm, id],
      );
      r.aliases++;
    }
    for (const [key, value] of Object.entries(c.settings)) {
      if (NO_EXPORTAR.has(key)) continue;
      await tx.run(
        `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
        [key, value, audit.now, audit.actor],
      );
      r.settings++;
    }
    await registrar(tx, ctx.actor, {
      accion: 'config_importar',
      entidad: 'base_datos',
      despues: { ...r, exportedAt: c.exportedAt },
    });
    return r;
  });
}
