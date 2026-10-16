import { createTestDb, insertAtencionRaw } from '@/test-utils/db';
import { r1Semanal, r2Mensual } from '../definitions/r1-r2';
import { buildPdfDefinition, chartSvg, renderPdf } from './pdf';

const header = {
  clinica: 'Clínica de prueba',
  generadoPor: 'Administrador',
  generadoEn: '2026-10-15T17:40:00Z',
};
const weekOptions = { weekStart: 6 };
const isPdf = (b: Uint8Array) => new TextDecoder().decode(b.slice(0, 5)) === '%PDF-';

describe('PDF', () => {
  it('genera SVG de gráficas sin DOM', () => {
    const svg = chartSvg(
      { type: 'bar', categories: ['A', 'B'], series: [{ name: 'x', data: [1, 2] }] },
      300,
      200,
    );
    expect(svg.startsWith('<svg')).toBe(true);
  });

  it.each([0, 1, 500])(
    'R1 se genera sin errores con %i registros',
    async (n) => {
      const t = await createTestDb();
      for (let i = 0; i < n; i++) {
        await insertAtencionRaw(
          t,
          { fecha: '2026-10-05', folio: 10_000 + i },
          { CARDIO: 'realizado', VISUAL: 'pendiente' },
        );
      }
      const doc = await r1Semanal.build(
        { db: t.db, weekOptions },
        { desde: '2026-10-03', hasta: '2026-10-09', periodoLabel: 'Semana 2' },
      );
      const bytes = await renderPdf(doc, header);
      expect(isPdf(bytes)).toBe(true);
    },
    30_000,
  );

  it('R2 sale en horizontal con encabezado y pie', async () => {
    const t = await createTestDb();
    const doc = await r2Mensual.build(
      { db: t.db, weekOptions },
      { desde: '2026-10-01', hasta: '2026-10-31', periodoLabel: 'Octubre 2026' },
    );
    const def = buildPdfDefinition(doc, header);
    expect(def.pageOrientation).toBe('landscape');
    expect(def.pageSize).toBe('LETTER');
    const footer = (def.footer as (p: number, n: number) => { columns: { text: string }[] })(1, 3);
    expect(footer.columns[1]!.text).toBe('Página 1 de 3');
    expect(footer.columns[0]!.text).toContain('Contiene datos sensibles');
  });
});
