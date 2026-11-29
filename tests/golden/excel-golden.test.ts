import { fullActor } from '@/core/auth/actor';
import { analizarArchivo, importar } from '@/features/importacion/importacion.service';
import type { FilaMapeada } from '@/features/importacion/mapper';
import { buildCompatWorkbook, workbookBytes } from '@/features/reportes/export/excel-compat';
import { loadFacts } from '@/features/reportes/engine/facts';
import { createTestDb, type TestDb } from '@/test-utils/db';
import { goldenAvailable, readGolden, readRealSeed } from './fixtures';

/**
 * Golden tests (§11.1): cifras calculadas a partir de las hojas tal como
 * están. Se omiten si los Excel originales no están en disco.
 */
const ESPERADO: Record<
  string,
  {
    n: number;
    m: number;
    f: number;
    cardio: number;
    audi: number;
    visual: number;
    cadera: number;
    meta: number;
  }
> = {
  'SEPT 1': { n: 41, m: 27, f: 14, cardio: 25, audi: 33, visual: 18, cadera: 26, meta: 4 },
  'SEPT 2': { n: 49, m: 22, f: 27, cardio: 33, audi: 38, visual: 28, cadera: 36, meta: 4 },
  'SEPT 3': { n: 34, m: 17, f: 17, cardio: 19, audi: 20, visual: 14, cadera: 24, meta: 3 },
  'SEP 4': { n: 70, m: 38, f: 32, cardio: 42, audi: 46, visual: 44, cadera: 56, meta: 3 },
  'SEM 1': { n: 13, m: 6, f: 7, cardio: 9, audi: 9, visual: 8, cadera: 9, meta: 1 },
  'SEM 2': { n: 60, m: 33, f: 27, cardio: 30, audi: 34, visual: 23, cadera: 36, meta: 6 },
  'SEM 3': { n: 26, m: 15, f: 11, cardio: 17, audi: 19, visual: 13, cadera: 19, meta: 5 },
};

function cifrasCrudas(filas: FilaMapeada[], generoM: string) {
  const out: Record<
    string,
    {
      n: number;
      m: number;
      f: number;
      cardio: number;
      audi: number;
      visual: number;
      cadera: number;
      meta: number;
    }
  > = {};
  for (const r of filas) {
    const o = (out[r.hoja] ??= { n: 0, m: 0, f: 0, cardio: 0, audi: 0, visual: 0, cadera: 0, meta: 0 });
    o.n++;
    if (r.valores.generoId === generoM) o.m++;
    else o.f++;
    o.cardio += r.crudos.cardio ? 1 : 0;
    o.audi += r.crudos.audi ? 1 : 0;
    o.visual += r.crudos.visual ? 1 : 0;
    o.cadera += r.crudos.cadera ? 1 : 0;
    o.meta += ['MB', 'MA', 'MAP'].includes(r.crudos.meta ?? '') ? 1 : 0;
  }
  return out;
}

describe.skipIf(!goldenAvailable)('golden: importación de los Excel reales', () => {
  let t: TestDb;
  let generoM: string;

  beforeAll(async () => {
    t = await createTestDb(readRealSeed());
    generoM = (await t.db.get<{ id: string }>(
      "SELECT id FROM catalogo_items WHERE catalogo = 'genero' AND code = 'M'",
    ))!.id;
  });

  it('septiembre y octubre: cifras por hoja tal como están (§11.1)', async () => {
    const sep = await analizarArchivo(t.db, readGolden('septiembre'), 'SEPTIEMBRE');
    const oct = await analizarArchivo(t.db, readGolden('octubre'), 'OCTUBRE');
    expect(sep.ignoradas).toEqual(['Hoja2']);
    expect(sep.filas).toHaveLength(194);
    expect(oct.filas).toHaveLength(99);
    expect({ ...cifrasCrudas(sep.filas, generoM), ...cifrasCrudas(oct.filas, generoM) }).toEqual(ESPERADO);
  });

  it('todas las filas válidas se resuelven sin valores desconocidos', async () => {
    for (const f of ['septiembre', 'octubre'] as const) {
      const a = await analizarArchivo(t.db, readGolden(f), f);
      expect(a.desconocidos).toEqual([]);
      expect(a.resumen.conErrores).toBe(0);
    }
  });

  it('paquetes de septiembre (§11.1)', async () => {
    const sep = await analizarArchivo(t.db, readGolden('septiembre'), 'SEPTIEMBRE');
    const codes = await t.db.all<{ id: string; code: string }>('SELECT id, code FROM paquetes');
    const code = new Map(codes.map((c) => [c.id, c.code]));
    const count = (c: string) => sep.filas.filter((f) => code.get(f.valores.paqueteId!) === c).length;
    expect({ PAQ4: count('PAQ4'), PAQ2: count('PAQ2'), PREM: count('PREM'), PAQ5: count('PAQ5') }).toEqual({
      PAQ4: 101,
      PAQ2: 27,
      PREM: 11,
      PAQ5: 8,
    });
    // "Cadera = 23" + "resto = 24": individuales, combinaciones y Paquete 4 + MA
    expect(count('IND') + count('PAQ4MA')).toBe(47);
  });

  it('importa 293 atenciones, es idempotente y reconstruye pendientes', async () => {
    const ctx = { db: t.db, actor: fullActor(t.adminId, t.deviceId) };
    const sep = await analizarArchivo(t.db, readGolden('septiembre'), 'SEPTIEMBRE');
    const oct = await analizarArchivo(t.db, readGolden('octubre'), 'OCTUBRE');
    expect(await importar(ctx, sep, { existentes: 'omitir' })).toEqual({
      insertados: 194,
      actualizados: 0,
      omitidos: 0,
      rechazados: 0,
    });
    expect(await importar(ctx, oct, { existentes: 'omitir' })).toMatchObject({ insertados: 99 });

    const again = await analizarArchivo(t.db, readGolden('octubre'), 'OCTUBRE');
    expect(again.resumen.existentes).toBe(99);
    expect(await importar(ctx, again, { existentes: 'omitir' })).toMatchObject({
      insertados: 0,
      omitidos: 99,
    });
    expect((await t.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM atenciones'))!.n).toBe(293);

    // Septiembre trae PENDIENTE: los estudios del paquete no marcados quedan pendientes.
    const pend = await t.db.get<{ n: number }>(
      `SELECT COUNT(*) AS n FROM atencion_estudios ae JOIN atenciones a ON a.id = ae.atencion_id
        WHERE ae.estado = 'pendiente' AND a.fecha BETWEEN '2026-09-01' AND '2026-09-30'`,
    );
    expect(pend!.n).toBeGreaterThan(0);
    expect(
      (await t.db.get<{ v: string }>("SELECT value AS v FROM app_settings WHERE key = 'folio.siguiente'"))!.v,
    ).toBe('3359');
  });

  it('ida y vuelta: exportar Excel compatible → importar → mismas cifras (§11.2)', async () => {
    const facts = await loadFacts(t.db, '2026-10-01', '2026-10-31');
    const bytes = workbookBytes(
      buildCompatWorkbook(facts, { incluirConteo: false, indicadores: 'incluido' }, { weekStart: 6 }),
    );
    const t2 = await createTestDb(readRealSeed());
    const a = await analizarArchivo(t2.db, bytes, 'roundtrip');
    expect(a.desconocidos).toEqual([]);
    expect(a.filas).toHaveLength(facts.length);
    const ctx2 = { db: t2.db, actor: fullActor(t2.adminId, t2.deviceId) };
    await importar(ctx2, a, { existentes: 'omitir' });
    const facts2 = await loadFacts(t2.db, '2026-10-01', '2026-10-31');
    const resumen = (fs: typeof facts) =>
      fs.map((f) => [
        f.folio,
        f.fecha,
        f.paquete.code,
        f.medio.code,
        f.pediatra?.label ?? null,
        f.estudios.map((e) => e.code).join(),
      ]);
    expect(resumen(facts2)).toEqual(resumen(facts));
  });
});
