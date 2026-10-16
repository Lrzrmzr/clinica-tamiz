import { clock } from '@/core/utils/clock';
import { codeId, createTestDb, insertAtencionRaw, type TestDb } from '@/test-utils/db';
import type { ReportDocument, ReportSection } from '../engine/types';
import { REPORTS } from '.';
import {
  r3Estudios,
  r4Pediatras,
  r5Medios,
  r6Sociodemografico,
  r7Pendientes,
  r8Listado,
  r9Comparativo,
} from './r3-r9';

const weekOptions = { weekStart: 6 };
const oct = { desde: '2026-10-01', hasta: '2026-10-31', periodoLabel: 'Octubre 2026' };
let t: TestDb;

const tableOf = (doc: ReportDocument, title: string) => {
  const s = doc.sections.find(
    (x): x is Extract<ReportSection, { kind: 'table' }> => x.kind === 'table' && x.title === title,
  );
  if (!s) throw new Error(`Sin tabla ${title}`);
  return s;
};

beforeEach(async () => {
  clock.set(() => new Date(2026, 9, 20, 12));
  t = await createTestDb();
  const ped = await codeId(t.db, 'medios_referencia', 'PED');
  const otro = await codeId(t.db, 'medios_referencia', 'OTRO');
  const [p1, p2] = (
    await t.db.all<{ id: string }>('SELECT id FROM pediatras WHERE especial IS NULL ORDER BY nombre LIMIT 2')
  ).map((r) => r.id);
  await insertAtencionRaw(
    t,
    { fecha: '2026-10-03', medio_referencia_id: ped, pediatra_id: p1! },
    { CARDIO: 'realizado', VISUAL: 'pendiente' },
  );
  await insertAtencionRaw(
    t,
    { fecha: '2026-10-04', medio_referencia_id: ped, pediatra_id: p1! },
    { CARDIO: 'realizado' },
  );
  await insertAtencionRaw(
    t,
    { fecha: '2026-10-06', medio_referencia_id: ped, pediatra_id: p2! },
    { AUDI: 'realizado' },
  );
  await insertAtencionRaw(
    t,
    { fecha: '2026-10-07', medio_referencia_id: otro, medio_referencia_otro: 'Radio local' },
    { AUDI: 'realizado' },
  );
  await insertAtencionRaw(t, { fecha: '2026-09-07' }, { CADERA: 'pendiente' });
  // Un pendiente de septiembre completado en octubre
  await t.db.run(
    "UPDATE atencion_estudios SET estado = 'realizado', fecha_realizado = '2026-10-10' WHERE atencion_id = (SELECT id FROM atenciones WHERE fecha = '2026-09-07')",
  );
});
afterEach(() => clock.reset());

describe('reportes R3–R9', () => {
  it('el registro incluye los nueve reportes', () => {
    expect(REPORTS.map((r) => r.id)).toEqual(['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9']);
  });

  it('R3 separa primera visita y pendientes completados', async () => {
    const doc = await r3Estudios.build({ db: t.db, weekOptions }, oct);
    const s = tableOf(doc, 'Por estudio');
    expect(s.rows.find((r) => r.label === 'Tamiz de cadera')).toMatchObject({
      visita: 0,
      completados: 1,
      total: 1,
    });
    expect(s.rows.find((r) => r.label === 'Tamiz visual')).toMatchObject({ abiertos: 1 });
    expect(s.totals).toMatchObject({ visita: 4, completados: 1 });
  });

  it('R4 ordena pediatras por pacientes', async () => {
    const doc = await r4Pediatras.build({ db: t.db, weekOptions }, oct);
    expect(tableOf(doc, 'Ranking').rows.map((r) => r.total)).toEqual([2, 1]);
  });

  it('R5 muestra tendencia de 6 meses y textos de "Otro"', async () => {
    const doc = await r5Medios.build({ db: t.db, weekOptions }, oct);
    expect(tableOf(doc, 'Tendencia (6 meses)').columns.map((c) => c.label)).toContain('Septiembre 2026');
    expect(tableOf(doc, 'Textos capturados en "Otro" (candidatos a nuevo medio)').rows).toEqual([
      { label: 'Radio local', total: 1 },
    ]);
  });

  it('R6 produce cruces con mapa de calor', async () => {
    const doc = await r6Sociodemografico.build({ db: t.db, weekOptions }, oct);
    expect(doc.sections.every((s) => s.kind === 'table' && s.heatmap)).toBe(true);
  });

  it('R7 lista pendientes abiertos', async () => {
    const doc = await r7Pendientes.build({ db: t.db, weekOptions }, oct);
    expect(tableOf(doc, 'Detalle').rows).toHaveLength(1);
  });

  it('R8 usa las columnas del Excel', async () => {
    const doc = await r8Listado.build({ db: t.db, weekOptions }, oct);
    const s = tableOf(doc, '4 atenciones');
    expect(s.columns).toHaveLength(23);
    expect(s.rows[0]).toMatchObject({ FECHA: '03/10/2026', NUMERO: 1 });
  });

  it('R9 compara dos periodos con Δ', async () => {
    const doc = await r9Comparativo.build(
      { db: t.db, weekOptions },
      { ...oct, comparar: { desde: '2026-09-01', hasta: '2026-09-30', periodoLabel: 'Septiembre 2026' } },
    );
    expect(tableOf(doc, 'Por paquete').totals).toEqual({ label: 'Total', a: 4, b: 1, delta: 3, pct: 300 });
  });
});
