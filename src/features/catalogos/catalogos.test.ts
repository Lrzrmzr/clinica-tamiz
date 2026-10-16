import { consultarBitacora } from '@/core/audit/bitacora';
import { fullActor, type Actor } from '@/core/auth/actor';
import { AppError } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { codeId, createTestDb, insertAtencionRaw, itemId, type TestDb } from '@/test-utils/db';
import {
  actualizarItem,
  borrarItem,
  crearItem,
  impactoItem,
  getItem,
  listItems,
  reordenarItems,
  setItemActivo,
} from './catalogos-sistema.service';
import {
  borrar,
  crearPaquete,
  impacto,
  listEstudios,
  listPaquetes,
  setActivo,
  setComposicion,
} from './operacion.service';

const expectCode = async (p: Promise<unknown>, code: AppError['code']) => {
  await expect(p).rejects.toSatisfy((e: unknown) => AppError.is(e, code));
};

describe('catálogos de sistema: reglas de protección (§9.7)', () => {
  let t: TestDb;
  let ctx: ServiceContext;
  beforeEach(async () => {
    t = await createTestDb();
    ctx = { db: t.db, actor: fullActor(t.adminId, t.deviceId) };
  });

  it('agregar valor pide motivo en catálogos protegidos', async () => {
    await expectCode(crearItem(ctx, 'escolaridad', { code: 'BACH', label: 'Bachillerato' }), 'VALIDATION');
    const item = await crearItem(ctx, 'escolaridad', { code: 'BACH', label: 'Bachillerato' }, 'Nuevo nivel');
    expect(item).toMatchObject({ code: 'BACH', active: true, sortOrder: 10 });
    const [log] = await consultarBitacora(t.db, { entidadId: item.id });
    expect(log).toMatchObject({ accion: 'crear', motivo: 'Nuevo nivel' });
  });

  it('no permite agregar en catálogos cerrados (género)', async () => {
    await expectCode(crearItem(ctx, 'genero', { code: 'X', label: 'Otro' }, 'm'), 'PROTECTED');
  });

  it('rechaza códigos duplicados', async () => {
    await expectCode(crearItem(ctx, 'escolaridad', { code: 'LIC', label: 'Lic' }, 'm'), 'CONFLICT');
  });

  it('cambiar etiqueta conserva el código, informa impacto y deja bitácora', async () => {
    const id = await itemId(t.db, 'institucion', 'PUB');
    await insertAtencionRaw(t, { institucion_id: id });
    await insertAtencionRaw(t, { institucion_id: id, fecha: '2026-09-01' });
    expect(await impactoItem(t.db, await getItem(t.db, id))).toEqual({
      atenciones: 2,
      desde: '2026-09-01',
      hasta: '2026-10-05',
    });
    const updated = await actualizarItem(ctx, id, { label: 'Pública' }, 'Ortografía');
    expect(updated).toMatchObject({ code: 'PUB', label: 'Pública' });
    const [log] = await consultarBitacora(t.db, { entidadId: id });
    expect(log).toMatchObject({
      antes: { label: 'Público' },
      despues: { label: 'Pública' },
      motivo: 'Ortografía',
    });
  });

  it('el código no se puede cambiar', async () => {
    const id = await itemId(t.db, 'institucion', 'PUB');
    await expectCode(actualizarItem(ctx, id, { code: 'X' } as never, 'm'), 'PROTECTED');
  });

  it('no desactiva valores de sistema (ND)', async () => {
    const nd = await itemId(t.db, 'escolaridad', 'ND');
    await expectCode(setItemActivo(ctx, nd, false, 'm'), 'PROTECTED');
  });

  it('desactiva y reactiva un valor normal', async () => {
    const id = await itemId(t.db, 'escolaridad', 'POS');
    expect((await setItemActivo(ctx, id, false, 'Duplica maestría')).active).toBe(false);
    expect((await setItemActivo(ctx, id, true, 'Error')).active).toBe(true);
  });

  it('borra físicamente solo si nunca se usó', async () => {
    const usado = await itemId(t.db, 'escolaridad', 'DOC');
    await insertAtencionRaw(t, { madre_escolaridad_id: usado });
    await expectCode(borrarItem(ctx, usado, 'm'), 'IN_USE');

    const nuevo = await crearItem(ctx, 'escolaridad', { code: 'BACH', label: 'Bachillerato' }, 'm');
    await borrarItem(ctx, nuevo.id, 'Creado por error');
    expect((await listItems(t.db, 'escolaridad')).some((i) => i.code === 'BACH')).toBe(false);
  });

  it('reordena todos los valores', async () => {
    const items = await listItems(t.db, 'institucion');
    await reordenarItems(ctx, 'institucion', items.map((i) => i.id).reverse());
    expect((await listItems(t.db, 'institucion')).map((i) => i.code)).toEqual(['PRIV', 'PUB']);
    await expectCode(reordenarItems(ctx, 'institucion', [items[0]!.id]), 'VALIDATION');
  });

  it('un actor sin permisos recibe FORBIDDEN', async () => {
    const consulta: Actor = {
      id: t.adminId,
      nombre: 'Consulta',
      deviceId: 'd',
      permisos: new Set(['catalogos.editar']),
    };
    await expectCode(
      crearItem({ db: t.db, actor: consulta }, 'escolaridad', { code: 'BACH', label: 'B' }, 'm'),
      'FORBIDDEN',
    );
  });
});

describe('catálogos de operación', () => {
  let t: TestDb;
  let ctx: ServiceContext;
  beforeEach(async () => {
    t = await createTestDb();
    ctx = { db: t.db, actor: fullActor(t.adminId, t.deviceId) };
  });

  it('crea un paquete con composición y rechaza dos metabólicos', async () => {
    const e = Object.fromEntries((await listEstudios(t.db)).map((x) => [x.code, x.id]));
    const id = await crearPaquete(ctx, {
      code: 'PAQ6',
      label: 'Paquete 6',
      estudioIds: [e.CARDIO!, e.AUDI!, e.MAP!],
    });
    const p = (await listPaquetes(t.db)).find((x) => x.id === id)!;
    expect(p).toMatchObject({
      code: 'PAQ6',
      exportLabel: 'PAQUETE 6',
      estudioIds: [e.CARDIO, e.AUDI, e.MAP],
    });
    await expectCode(
      crearPaquete(ctx, { code: 'PAQ7', label: 'Paquete 7', estudioIds: [e.MB!, e.MA!] }),
      'VALIDATION',
    );
  });

  it('cambiar la composición no altera las atenciones previas', async () => {
    const paq4 = await codeId(t.db, 'paquetes', 'PAQ4');
    const atencion = await insertAtencionRaw(
      t,
      {},
      { CARDIO: 'realizado', AUDI: 'realizado', VISUAL: 'realizado', CADERA: 'realizado' },
    );
    const e = Object.fromEntries((await listEstudios(t.db)).map((x) => [x.code, x.id]));
    await setComposicion(ctx, paq4, [e.CARDIO!, e.AUDI!]);
    const n = await t.db.get<{ n: number }>(
      'SELECT COUNT(*) AS n FROM atencion_estudios WHERE atencion_id = ?',
      [atencion],
    );
    expect(n?.n).toBe(4);
    expect((await listPaquetes(t.db)).find((p) => p.id === paq4)!.estudioIds).toHaveLength(2);
  });

  it('no borra un paquete usado; sí lo desactiva', async () => {
    const paq2 = await codeId(t.db, 'paquetes', 'PAQ2');
    await insertAtencionRaw(t, { paquete_id: paq2 });
    expect((await impacto(t.db, 'paquetes', paq2)).atenciones).toBe(1);
    await expectCode(borrar(ctx, 'paquetes', paq2), 'IN_USE');
    await setActivo(ctx, 'paquetes', paq2, false);
    expect((await listPaquetes(t.db)).find((p) => p.id === paq2)!.active).toBe(false);
  });

  it('el medio "Otro" no se desactiva', async () => {
    await expectCode(
      setActivo(ctx, 'medios_referencia', await codeId(t.db, 'medios_referencia', 'OTRO'), false),
      'PROTECTED',
    );
  });
});
