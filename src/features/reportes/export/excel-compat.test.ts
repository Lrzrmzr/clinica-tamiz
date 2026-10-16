import * as XLSX from 'xlsx';
import { codeId, createTestDb, insertAtencionRaw, itemId, type TestDb } from '@/test-utils/db';
import { r1Semanal } from '../definitions/r1-r2';
import { loadFacts } from '../engine/facts';
import { reportToCsv, reportToXlsx } from '../renderers/tabular';
import { buildCompatWorkbook, columnsFor, toExcelRow, workbookBytes } from './excel-compat';

const weekOptions = { weekStart: 6 };
const opts = { incluirConteo: true, indicadores: 'incluido' as const };
let t: TestDb;

beforeEach(async () => {
  t = await createTestDb();
  const ind = await codeId(t.db, 'paquetes', 'IND');
  const ped = await codeId(t.db, 'medios_referencia', 'PED');
  const nd = await itemId(t.db, 'rango_edad_padres', 'ND');
  const ndEsc = await itemId(t.db, 'escolaridad', 'ND');
  const lt1m = await itemId(t.db, 'rango_edad_paciente', 'LT1M');
  const medrano = (await t.db.get<{ id: string }>(
    "SELECT id FROM pediatras WHERE nombre LIKE 'Sergio Octavio%'",
  ))!.id;
  await insertAtencionRaw(
    t,
    {
      fecha: '2026-10-02',
      folio: 3261,
      rango_edad_id: lt1m,
      padre_rango_edad_id: nd,
      padre_escolaridad_id: ndEsc,
    },
    { CARDIO: 'realizado', AUDI: 'realizado', VISUAL: 'pendiente', CADERA: 'pendiente', MA: 'realizado' },
  );
  await insertAtencionRaw(
    t,
    { fecha: '2026-10-05', folio: 3262, paquete_id: ind, medio_referencia_id: ped, pediatra_id: medrano },
    { AUDI: 'realizado', CADERA: 'realizado' },
  );
});

describe('Excel compatible', () => {
  it('mapea una atención al formato de columnas actual', async () => {
    const [a, b] = await loadFacts(t.db, '2026-10-01', '2026-10-31');
    expect(toExcelRow(a!, opts)).toMatchObject({
      NUMERO: 1,
      FOLIO: 3261,
      GENERO: 'M',
      EDAD: '< 1 MES',
      PAQUETE: 'PAQUETE 4',
      CONTEO: 3,
      PENDIENTE: 2,
      'FECHA DE CONT': 0,
      META: 'MA',
      CARDIO: 1,
      VISUAL: 1,
      PAPA: 0,
      'ESCOLARDAD 2': 0,
      INSTITUCION: 'PRIVADO',
      REFERIDO: 'FACEBOOK',
      PEDIATRA: null,
    });
    expect(toExcelRow(a!, { ...opts, indicadores: 'realizado' })).toMatchObject({
      VISUAL: 0,
      CADERA: 0,
      CARDIO: 1,
    });
    expect(toExcelRow(b!, opts)).toMatchObject({
      PAQUETE: 'TAMIZ AUDITIVO + CADERA',
      META: 0,
      REFERIDO: 'PEDIATRA',
      PEDIATRA: 'DR SERGIO OCTAVIO MEDRANO',
    });
  });

  it('crea una hoja por semana con las columnas del archivo', async () => {
    const facts = await loadFacts(t.db, '2026-10-01', '2026-10-31');
    const wb = XLSX.read(workbookBytes(buildCompatWorkbook(facts, opts, weekOptions)), { cellDates: true });
    expect(wb.SheetNames).toEqual(['SEM 1', 'SEM 2']);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets['SEM 1']!, { header: 1 });
    expect(rows[0]).toHaveLength(23);
    expect((rows[1] as unknown[])[0]).toBeInstanceOf(Date);
  });

  it('formato de octubre: sin CONTEO/PENDIENTE/FECHA DE CONT', () => {
    expect(columnsFor({ ...opts, incluirConteo: false })).toHaveLength(20);
  });
});

describe('Excel y CSV del reporte', () => {
  it('una hoja por tabla y CSV con BOM', async () => {
    const doc = await r1Semanal.build(
      { db: t.db, weekOptions },
      { desde: '2026-10-01', hasta: '2026-10-31', periodoLabel: 'Octubre' },
    );
    const wb = XLSX.read(reportToXlsx(doc));
    expect(wb.SheetNames).toContain('Por paquete');
    const csv = reportToCsv(doc);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('Por paquete\r\nPaquete,Total,%');
  });
});
