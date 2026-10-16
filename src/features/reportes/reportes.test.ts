import { codeId, createTestDb, insertAtencionRaw, itemId, type TestDb } from '@/test-utils/db';
import { crossTab } from './engine/aggregate';
import { loadCompletados, loadFacts } from './engine/facts';
import type { ReportSection } from './engine/types';
import { r1Semanal, r2Mensual } from './definitions/r1-r2';

const weekOptions = { weekStart: 6 };
let t: TestDb;

const table = (sections: ReportSection[], title: string) => {
  const s = sections.find((x) => x.kind === 'table' && x.title === title);
  if (!s || s.kind !== 'table') throw new Error(`No existe la tabla ${title}`);
  return s;
};

beforeEach(async () => {
  t = await createTestDb();
  const paq2 = await codeId(t.db, 'paquetes', 'PAQ2');
  const ped = await codeId(t.db, 'medios_referencia', 'PED');
  const fem = await itemId(t.db, 'genero', 'F');
  const pediatra = (await t.db.get<{ id: string }>(
    "SELECT id FROM pediatras WHERE nombre = 'Ximena Navarrete'",
  ))!.id;
  // Semana 2 de octubre (3–9): 3 atenciones
  await insertAtencionRaw(
    t,
    { fecha: '2026-10-03', folio: 1 },
    { CARDIO: 'realizado', AUDI: 'realizado', VISUAL: 'pendiente', CADERA: 'pendiente' },
  );
  await insertAtencionRaw(
    t,
    { fecha: '2026-10-05', folio: 2, genero_id: fem },
    { CARDIO: 'realizado', AUDI: 'realizado', VISUAL: 'realizado', CADERA: 'realizado', MB: 'realizado' },
  );
  await insertAtencionRaw(
    t,
    { fecha: '2026-10-09', folio: 3, paquete_id: paq2, medio_referencia_id: ped, pediatra_id: pediatra },
    { VISUAL: 'realizado', CADERA: 'realizado' },
  );
  // Semana 1 de octubre y septiembre (mes anterior)
  await insertAtencionRaw(t, { fecha: '2026-10-01', folio: 4 }, { CARDIO: 'realizado' });
  await insertAtencionRaw(t, { fecha: '2026-09-20', folio: 5 }, { CARDIO: 'realizado' });
  await insertAtencionRaw(t, { fecha: '2026-09-21', folio: 6 }, { CARDIO: 'realizado' });
  // Eliminada: no cuenta
  await insertAtencionRaw(
    t,
    { fecha: '2026-10-04', folio: 7, deleted_at: '2026-10-05' },
    { CARDIO: 'realizado' },
  );
});

describe('loadFacts', () => {
  it('excluye eliminadas, numera por mes y resuelve dimensiones', async () => {
    const facts = await loadFacts(t.db, '2026-10-03', '2026-10-09');
    expect(facts.map((f) => [f.folio, f.numero])).toEqual([
      [1, 2],
      [2, 3],
      [3, 4],
    ]);
    expect(facts[2]!.pediatra?.label).toBe('Dra. Ximena Navarrete');
    expect(facts[2]!.pediatra?.exportLabel).toBe('DRA XIMENA NAVARRETE');
    expect(facts[0]!.rangoEdad.exportLabel).toBe('1-3 MESES');
  });

  it('filtra por paquete', async () => {
    const paq2 = await codeId(t.db, 'paquetes', 'PAQ2');
    expect(await loadFacts(t.db, '2026-10-01', '2026-10-31', { paqueteIds: [paq2] })).toHaveLength(1);
  });

  it('cuenta pendientes completados por fecha de realización', async () => {
    await t.db.run("UPDATE atencion_estudios SET estado = 'realizado', fecha_realizado = '2026-10-12'");
    const r = await loadCompletados(t.db, '2026-10-10', '2026-10-16');
    expect(r.reduce((s, x) => s + x.n, 0)).toBeGreaterThan(0);
  });
});

describe('crossTab', () => {
  it('reparte la dimensión estudio y agrupa por semana', async () => {
    const facts = await loadFacts(t.db, '2026-10-01', '2026-10-31');
    const ct = crossTab(facts, 'estudio', 'semana', 'atenciones', { weekOptions });
    const cardio = ct.rows.find((r) => r.label === 'Tamiz cardiológico')!;
    expect(ct.cells.get(cardio.key)?.get('2026-10-S1')).toBe(1);
    expect(ct.cells.get(cardio.key)?.get('2026-10-S2')).toBe(2);
    expect(ct.rowTotals.get(cardio.key)).toBe(3);
  });
});

describe('R1 semanal', () => {
  it('KPIs y tablas de la semana', async () => {
    const doc = await r1Semanal.build(
      { db: t.db, weekOptions },
      { desde: '2026-10-03', hasta: '2026-10-09', periodoLabel: 'Semana 2' },
    );
    const k = doc.sections[0];
    expect(k).toEqual({
      kind: 'kpis',
      items: [
        { label: 'Atenciones', value: 3 },
        { label: 'Estudios realizados', value: 9 },
        { label: 'Pendientes generados', value: 2 },
      ],
    });
    const paquete = table(doc.sections, 'Por paquete');
    expect(paquete.rows.map((r) => [r.label, r.total, r.pct])).toEqual([
      ['Paquete 2', 1, 33.3],
      ['Paquete 4', 2, 66.7],
    ]);
    expect(table(doc.sections, 'Tamiz metabólico').rows.map((r) => [r.label, r.total])).toEqual([
      ['Ninguno', 2],
      ['MB', 1],
    ]);
    expect(table(doc.sections, 'Por estudio').totals).toEqual({
      label: 'Total',
      incluidos: 11,
      visita: 9,
      pendientes: 2,
    });
  });

  it('funciona sin registros', async () => {
    const doc = await r1Semanal.build(
      { db: t.db, weekOptions },
      { desde: '2027-01-01', hasta: '2027-01-02', periodoLabel: '' },
    );
    expect(doc.sections[0]).toMatchObject({ items: [{ value: 0 }, { value: 0 }, { value: 0 }] });
  });
});

describe('R2 mensual', () => {
  it('desglosa por semana y compara contra el mes anterior', async () => {
    const doc = await r2Mensual.build(
      { db: t.db, weekOptions },
      { desde: '2026-10-01', hasta: '2026-10-31', periodoLabel: 'Octubre' },
    );
    const k = doc.sections[0];
    expect(k?.kind === 'kpis' && k.items[0]).toEqual({ label: 'Atenciones', value: 4, delta: 100 });
    const chart = doc.sections[1];
    expect(chart).toMatchObject({
      kind: 'chart',
      spec: { categories: ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'], series: [{ data: [1, 3, 0, 0, 0, 0] }] },
    });
    const paquete = table(doc.sections, 'Por paquete');
    expect(paquete.columns.map((c) => c.label)).toEqual(['Paquete', 'S1', 'S2', 'Total']);
    expect(paquete.totals).toEqual({ label: 'Total', '2026-10-S1': 1, '2026-10-S2': 3, total: 4 });
  });
});
