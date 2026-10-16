import { z } from 'zod';
import { assertCan } from '@/core/auth/actor';
import type { Db } from '@/core/db/adapter';
import { AppError } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { clock } from '@/core/utils/clock';
import { newId } from '@/core/utils/ids';
import type { WeekOptions } from '@/core/utils/weeks';
import { parseOrThrow } from '@/core/validation/parse';
import { crossTab, crossTabToTable, sortByTotal } from '../engine/aggregate';
import { DIMENSIONS, METRICS, isDimensionKey } from '../engine/dimensions';
import { loadFacts } from '../engine/facts';
import type { ReportDocument, ReportSection } from '../engine/types';

const dimension = z.string().refine(isDimensionKey, 'Dimensión inválida');

/** Configuración del constructor. Solo admite claves de la lista blanca. */
export const builderConfigSchema = z.object({
  filas: dimension,
  columnas: dimension.nullable().default(null),
  metrica: z.enum(['atenciones', 'realizados', 'pendientes']).default('atenciones'),
  filtros: z
    .object({
      paqueteIds: z.array(z.string()).optional(),
      medioIds: z.array(z.string()).optional(),
      pediatraIds: z.array(z.string()).optional(),
      institucionIds: z.array(z.string()).optional(),
      generoIds: z.array(z.string()).optional(),
    })
    .default({}),
  orden: z.enum(['catalogo', 'total']).default('catalogo'),
});
export type BuilderConfig = z.output<typeof builderConfigSchema>;

/** Tabla cruzada libre (§6.3) como ReportDocument: se exporta igual que cualquier reporte. */
export async function buildCustomReport(
  db: Db,
  weekOptions: WeekOptions,
  input: z.input<typeof builderConfigSchema>,
  periodo: { desde: string; hasta: string; label: string },
): Promise<ReportDocument> {
  const cfg = parseOrThrow(builderConfigSchema, input);
  if (cfg.columnas === cfg.filas) throw new AppError('VALIDATION', 'Filas y columnas deben ser distintas');
  const facts = await loadFacts(db, periodo.desde, periodo.hasta, cfg.filtros);
  let ct = crossTab(
    facts,
    cfg.filas as keyof typeof DIMENSIONS,
    cfg.columnas as keyof typeof DIMENSIONS | null,
    cfg.metrica,
    {
      weekOptions,
    },
  );
  if (cfg.orden === 'total') ct = sortByTotal(ct);
  const filasLabel = DIMENSIONS[cfg.filas as keyof typeof DIMENSIONS].label;
  const colsLabel = cfg.columnas ? DIMENSIONS[cfg.columnas as keyof typeof DIMENSIONS].label : null;
  const table = crossTabToTable(ct, filasLabel, { withPct: !cfg.columnas });
  const metrica = METRICS[cfg.metrica].label;

  const sections: ReportSection[] = [
    { kind: 'kpis', items: [{ label: metrica, value: ct.total }] },
    {
      kind: 'chart',
      title: `${metrica} por ${filasLabel.toLowerCase()}${colsLabel ? ` y ${colsLabel.toLowerCase()}` : ''}`,
      spec: cfg.columnas
        ? {
            type: 'stacked',
            categories: ct.rows.map((r) => r.label),
            series: ct.cols.map((c) => ({
              name: c.label,
              data: ct.rows.map((r) => ct.cells.get(r.key)?.get(c.key) ?? 0),
            })),
          }
        : {
            type: 'hbar',
            categories: ct.rows.map((r) => r.label),
            series: [{ name: metrica, data: ct.rows.map((r) => ct.rowTotals.get(r.key) ?? 0) }],
          },
    },
    {
      kind: 'table',
      title: colsLabel ? `${filasLabel} × ${colsLabel}` : filasLabel,
      heatmap: !!cfg.columnas,
      ...table,
    },
  ];
  return {
    title: `${metrica} por ${filasLabel.toLowerCase()}`,
    subtitle: periodo.label,
    orientation: ct.cols.length > 8 ? 'landscape' : 'portrait',
    sections,
  };
}

// ── Favoritos ───────────────────────────────────────────────────────────────

export interface SavedReport {
  id: string;
  nombre: string;
  config: BuilderConfig;
  updatedAt: string;
}

export async function listSavedReports(db: Db): Promise<SavedReport[]> {
  const rows = await db.all<{ id: string; nombre: string; config_json: string; updated_at: string }>(
    'SELECT id, nombre, config_json, updated_at FROM saved_reports ORDER BY nombre COLLATE NOCASE',
  );
  return rows.flatMap((r) => {
    const parsed = builderConfigSchema.safeParse(JSON.parse(r.config_json));
    // Un favorito con una dimensión que ya no existe se omite en lugar de romper la pantalla.
    return parsed.success
      ? [{ id: r.id, nombre: r.nombre, config: parsed.data, updatedAt: r.updated_at }]
      : [];
  });
}

export async function saveReport(
  ctx: ServiceContext,
  nombre: string,
  input: z.input<typeof builderConfigSchema>,
) {
  assertCan(ctx.actor, 'reportes.constructor');
  const name = nombre.trim();
  if (!name)
    throw new AppError('VALIDATION', 'Escribe un nombre', [{ field: 'nombre', message: 'Obligatorio' }]);
  const cfg = parseOrThrow(builderConfigSchema, input);
  const now = clock.nowIso();
  const existing = await ctx.db.get<{ id: string }>(
    'SELECT id FROM saved_reports WHERE nombre = ? COLLATE NOCASE',
    [name],
  );
  if (existing) {
    await ctx.db.run(
      'UPDATE saved_reports SET config_json = ?, updated_at = ?, updated_by = ? WHERE id = ?',
      [JSON.stringify(cfg), now, ctx.actor.id, existing.id],
    );
    return existing.id;
  }
  const id = newId();
  await ctx.db.run(
    'INSERT INTO saved_reports (id, nombre, config_json, created_at, created_by, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, name, JSON.stringify(cfg), now, ctx.actor.id, now, ctx.actor.id],
  );
  return id;
}

export async function deleteSavedReport(ctx: ServiceContext, id: string) {
  assertCan(ctx.actor, 'reportes.constructor');
  await ctx.db.run('DELETE FROM saved_reports WHERE id = ?', [id]);
}
