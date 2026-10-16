import { clock } from '@/core/utils/clock';
import { createTestDb, insertAtencionRaw } from '@/test-utils/db';
import { loadDashboard } from './dashboard.service';

afterEach(() => clock.reset());

describe('dashboard', () => {
  it('cuenta hoy, semana de la clínica, mes y pendientes', async () => {
    clock.set(() => new Date(2026, 9, 7, 12)); // miércoles 7 de octubre (semana 3–9)
    const t = await createTestDb();
    await insertAtencionRaw(t, { fecha: '2026-10-07' }, { VISUAL: 'pendiente' });
    await insertAtencionRaw(t, { fecha: '2026-10-07' });
    await insertAtencionRaw(t, { fecha: '2026-10-03' });
    await insertAtencionRaw(t, { fecha: '2026-10-02' });
    await insertAtencionRaw(t, { fecha: '2026-09-30' });
    const d = await loadDashboard(t.db, { weekStart: 6 });
    expect({ hoy: d.hoy, semana: d.semana, mes: d.mes, pendientes: d.pendientes }).toEqual({
      hoy: 2,
      semana: 3,
      mes: 4,
      pendientes: 1,
    });
    expect(d.porDia.map((x) => x.n)).toEqual([1, 0, 0, 0, 2, 0, 0]);
    expect(d.porDia[0]!.dia).toBe('sáb');
  });
});
