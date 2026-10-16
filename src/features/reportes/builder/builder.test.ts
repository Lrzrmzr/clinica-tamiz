import { fullActor } from '@/core/auth/actor';
import { AppError } from '@/core/errors/app-error';
import { codeId, createTestDb, insertAtencionRaw, itemId, type TestDb } from '@/test-utils/db';
import { buildCustomReport, deleteSavedReport, listSavedReports, saveReport } from './builder';

const weekOptions = { weekStart: 6 };
const oct = { desde: '2026-10-01', hasta: '2026-10-31', label: 'Octubre 2026' };
let t: TestDb;

beforeEach(async () => {
  t = await createTestDb();
  const pub = await itemId(t.db, 'institucion', 'PUB');
  await insertAtencionRaw(t, { fecha: '2026-10-02' }, { CARDIO: 'realizado' });
  await insertAtencionRaw(
    t,
    { fecha: '2026-10-05', institucion_id: pub },
    { CARDIO: 'realizado', AUDI: 'pendiente' },
  );
  await insertAtencionRaw(t, { fecha: '2026-10-06', institucion_id: pub }, { CARDIO: 'realizado' });
});

describe('constructor de reportes', () => {
  it('cruza dos dimensiones con filtros', async () => {
    const pub = await itemId(t.db, 'institucion', 'PUB');
    const doc = await buildCustomReport(
      t.db,
      weekOptions,
      { filas: 'paquete', columnas: 'semana', filtros: { institucionIds: [pub] } },
      oct,
    );
    const table = doc.sections.find((s) => s.kind === 'table');
    expect(table?.kind === 'table' && table.totals).toEqual({ label: 'Total', '2026-10-S2': 2, total: 2 });
  });

  it('métrica de pendientes por estudio', async () => {
    const doc = await buildCustomReport(t.db, weekOptions, { filas: 'estudio', metrica: 'pendientes' }, oct);
    const table = doc.sections.find((s) => s.kind === 'table');
    expect(table?.kind === 'table' && table.rows).toEqual([{ label: 'Tamiz auditivo', total: 1, pct: 100 }]);
  });

  it('rechaza dimensiones fuera de la lista blanca', async () => {
    await expect(
      buildCustomReport(t.db, weekOptions, { filas: 'a.id; DROP TABLE atenciones' as never }, oct),
    ).rejects.toSatisfy((e: unknown) => AppError.is(e, 'VALIDATION'));
  });

  it('guarda, actualiza por nombre y borra favoritos', async () => {
    const ctx = { db: t.db, actor: fullActor(t.adminId, t.deviceId) };
    await saveReport(ctx, 'Paquetes por semana', { filas: 'paquete', columnas: 'semana' });
    await saveReport(ctx, 'paquetes por semana', { filas: 'paquete', columnas: 'mes' });
    const list = await listSavedReports(t.db);
    expect(list).toHaveLength(1);
    expect(list[0]!.config.columnas).toBe('mes');
    await deleteSavedReport(ctx, list[0]!.id);
    expect(await listSavedReports(t.db)).toEqual([]);
    expect(await codeId(t.db, 'paquetes', 'PAQ4')).toBeTruthy();
  });
});
