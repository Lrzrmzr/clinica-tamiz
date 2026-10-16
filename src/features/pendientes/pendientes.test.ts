import { consultarBitacora } from '@/core/audit/bitacora';
import { fullActor } from '@/core/auth/actor';
import { AppError } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { clock } from '@/core/utils/clock';
import { codeId, createTestDb, insertAtencionRaw, type TestDb } from '@/test-utils/db';
import {
  cancelarPendiente,
  completarPendiente,
  contarPendientes,
  listPendientes,
} from './pendientes.service';

let t: TestDb;
let ctx: ServiceContext;

beforeEach(async () => {
  clock.set(() => new Date(2026, 9, 15, 12));
  t = await createTestDb();
  ctx = { db: t.db, actor: fullActor(t.adminId, t.deviceId) };
});
afterEach(() => clock.reset());

describe('pendientes', () => {
  it('lista por antigüedad con días transcurridos y filtra por mínimo de días', async () => {
    await insertAtencionRaw(t, { fecha: '2026-10-10' }, { CARDIO: 'realizado', VISUAL: 'pendiente' });
    await insertAtencionRaw(t, { fecha: '2026-10-01' }, { VISUAL: 'pendiente', CADERA: 'pendiente' });
    await insertAtencionRaw(t, { fecha: '2026-10-02' }, { CARDIO: 'realizado' });
    await insertAtencionRaw(t, { fecha: '2026-10-03', deleted_at: 'x' }, { CADERA: 'pendiente' });

    const list = await listPendientes(t.db);
    expect(list.map((p) => [p.fecha, p.dias, p.estudios.map((e) => e.code)])).toEqual([
      ['2026-10-01', 14, ['VISUAL', 'CADERA']],
      ['2026-10-10', 5, ['VISUAL']],
    ]);
    expect(await contarPendientes(t.db)).toBe(3);
    expect(await listPendientes(t.db, { minDias: 7 })).toHaveLength(1);
  });

  it('completar guarda la fecha y deja bitácora; ya no aparece', async () => {
    const id = await insertAtencionRaw(t, { fecha: '2026-10-10' }, { VISUAL: 'pendiente' });
    const visual = await codeId(t.db, 'estudios', 'VISUAL');
    await completarPendiente(ctx, id, visual, '2026-10-14');
    const row = await t.db.get(
      'SELECT estado, fecha_realizado FROM atencion_estudios WHERE atencion_id = ?',
      [id],
    );
    expect(row).toEqual({ estado: 'realizado', fecha_realizado: '2026-10-14' });
    expect(await listPendientes(t.db)).toEqual([]);
    expect(await consultarBitacora(t.db, { accion: 'completar' })).toHaveLength(1);
  });

  it('valida la fecha de completado y el estado', async () => {
    const id = await insertAtencionRaw(
      t,
      { fecha: '2026-10-10' },
      { VISUAL: 'pendiente', CARDIO: 'realizado' },
    );
    const visual = await codeId(t.db, 'estudios', 'VISUAL');
    const cardio = await codeId(t.db, 'estudios', 'CARDIO');
    const isValidation = (e: unknown) => AppError.is(e, 'VALIDATION');
    await expect(completarPendiente(ctx, id, visual, '2026-10-09')).rejects.toSatisfy(isValidation);
    await expect(completarPendiente(ctx, id, visual, '2026-10-16')).rejects.toSatisfy(isValidation);
    await expect(completarPendiente(ctx, id, cardio)).rejects.toSatisfy(isValidation);
  });

  it('cancelar marca el estudio como cancelado', async () => {
    const id = await insertAtencionRaw(t, {}, { CADERA: 'pendiente' });
    await cancelarPendiente(ctx, id, await codeId(t.db, 'estudios', 'CADERA'));
    expect(await t.db.get('SELECT estado FROM atencion_estudios WHERE atencion_id = ?', [id])).toEqual({
      estado: 'cancelado',
    });
  });
});
