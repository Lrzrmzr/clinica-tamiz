import { fullActor } from '@/core/auth/actor';
import { AppError } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { nameSimilarity } from '@/core/utils/similarity';
import { createTestDb, insertAtencionRaw, type TestDb } from '@/test-utils/db';
import {
  borrarPediatra,
  buscarPediatras,
  crearPediatra,
  fusionarPediatras,
  listPediatras,
  nombreExport,
  posiblesDuplicados,
} from './pediatras.service';

describe('nameSimilarity', () => {
  it.each([
    ['SERGIO MEDRANO', 'SERGIO OCTAVIO MEDRANO', 0.85],
    ['MEDRANO', 'SERGIO OCTAVIO MEDRANO', 0.85],
    ['MIREIA CARDENAS', 'MIREYA CARDENAS', 0.85],
    ['RIGOVERTO', 'RIGOBERTO', 0.8],
  ])('%s ≈ %s', (a, b, min) => {
    expect(nameSimilarity(a, b)).toBeGreaterThanOrEqual(min);
  });

  it('distingue nombres distintos', () => {
    expect(nameSimilarity('LORENA LARA', 'MONICA ARELLANO')).toBeLessThan(0.5);
    expect(nameSimilarity('LETICIA ROBLEDO', 'NADIA ROBLEDO')).toBeLessThan(0.8);
  });
});

describe('pediatras', () => {
  let t: TestDb;
  let ctx: ServiceContext;
  beforeEach(async () => {
    t = await createTestDb();
    ctx = { db: t.db, actor: fullActor(t.adminId, t.deviceId) };
  });

  it('busca por fragmento y deja los especiales al final', async () => {
    const r = await buscarPediatras(t.db, 'medr');
    expect(r[0]!.pediatra.nombre).toBe('Sergio Octavio Medrano');
    expect(r.at(-1)!.pediatra.especial).not.toBeNull();
  });

  it('el alta rápida sugiere similares antes de crear', async () => {
    const r = await crearPediatra(ctx, { titulo: 'Dr', nombre: 'Sergio Medrano' });
    expect(r.status).toBe('similares');
    if (r.status === 'similares') expect(r.sugerencias[0]!.pediatra.nombre).toBe('Sergio Octavio Medrano');

    const forced = await crearPediatra(ctx, { titulo: 'Dr', nombre: 'Sergio Medrano' }, true);
    expect(forced.status).toBe('creado');
  });

  it('crea un pediatra nuevo y rechaza el nombre exacto repetido', async () => {
    const r = await crearPediatra(ctx, { titulo: 'Dra', nombre: '  Ximena   Ruiz ' });
    expect(r.status === 'creado' && r.pediatra.nombre).toBe('Ximena Ruiz');
    await expect(crearPediatra(ctx, { titulo: 'Dra', nombre: 'XIMENA RUIZ' })).rejects.toSatisfy(
      (e: unknown) => AppError.is(e, 'CONFLICT'),
    );
  });

  it('fusionar reasigna atenciones, crea alias y conserva trazabilidad', async () => {
    const dup = await crearPediatra(ctx, { titulo: 'Dr', nombre: 'Sergio Medrano' }, true);
    if (dup.status !== 'creado') throw new Error();
    const all = await listPediatras(t.db);
    const destino = all.find((p) => p.nombre === 'Sergio Octavio Medrano')!;
    await insertAtencionRaw(t, { pediatra_id: dup.pediatra.id });
    await insertAtencionRaw(t, { pediatra_id: dup.pediatra.id });

    const r = await fusionarPediatras(ctx, dup.pediatra.id, destino.id);
    expect(r.atencionesReasignadas).toBe(2);

    const after = await listPediatras(t.db);
    expect(after.find((p) => p.id === destino.id)!.atenciones).toBe(2);
    expect(after.some((p) => p.id === dup.pediatra.id)).toBe(false);
    const alias = await t.db.get<{ valor_id: string }>(
      "SELECT valor_id FROM import_aliases WHERE campo = 'pediatra' AND alias_norm = ?",
      [nombreExport(dup.pediatra)],
    );
    expect(alias?.valor_id).toBe(destino.id);
  });

  it('no borra un pediatra con atenciones', async () => {
    const p = (await listPediatras(t.db))[5]!;
    await insertAtencionRaw(t, { pediatra_id: p.id });
    await expect(borrarPediatra(ctx, p.id)).rejects.toSatisfy((e: unknown) => AppError.is(e, 'IN_USE'));
  });

  it('sugiere posibles duplicados del seed (Lorena Lara / Leticia Lara …)', async () => {
    const pares = await posiblesDuplicados(t.db);
    expect(pares.length).toBeGreaterThan(0);
  });
});
