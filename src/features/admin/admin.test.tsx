// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { consultarBitacora } from '@/core/audit/bitacora';
import { fullActor } from '@/core/auth/actor';
import type { ServiceContext } from '@/core/services/context';
import { codeId, createTestDb, insertAtencionRaw, itemId, type TestDb } from '@/test-utils/db';
import { renderWithApp } from '@/test-utils/render';
import {
  borrarAlias,
  convertirOtroEnMedio,
  listAliases,
  renombrarPerfil,
  unificarTexto,
  valoresTexto,
} from './admin.service';
import CatalogosSistemaPage from './CatalogosSistemaPage';

let t: TestDb;
let ctx: ServiceContext;
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});
beforeEach(async () => {
  t = await createTestDb();
  ctx = { db: t.db, actor: fullActor(t.adminId, t.deviceId) };
});

describe('servicios de administración', () => {
  it('unifica variantes de zona', async () => {
    await insertAtencionRaw(t, { zona: 'NEZA' });
    await insertAtencionRaw(t, { zona: 'Neza ' });
    await insertAtencionRaw(t, { zona: 'TLAHUAC' });
    expect((await valoresTexto(t.db, 'zona')).map((v) => v.norm)).toEqual(['NEZA', 'NEZA', 'TLAHUAC']);
    expect(await unificarTexto(ctx, 'zona', ['NEZA', 'Neza '], 'Nezahualcóyotl')).toBe(2);
    expect((await valoresTexto(t.db, 'zona'))[0]).toMatchObject({ valor: 'Nezahualcóyotl', veces: 2 });
  });

  it('convierte un texto de "Otro" en medio y reasigna las atenciones', async () => {
    const otro = await codeId(t.db, 'medios_referencia', 'OTRO');
    const fb = await codeId(t.db, 'medios_referencia', 'FB');
    await insertAtencionRaw(t, { medio_referencia_id: otro, medio_referencia_otro: 'Radio local' });
    await insertAtencionRaw(t, { medio_referencia_id: otro, medio_referencia_otro: 'RADIO LOCAL' });
    expect(await convertirOtroEnMedio(ctx, 'RADIO LOCAL', fb)).toBe(2);
    expect(
      (await t.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM atenciones WHERE medio_referencia_id = ?', [
        fb,
      ]))!.n,
    ).toBe(2);
    expect((await listAliases(t.db)).some((a) => a.aliasNorm === 'RADIO LOCAL')).toBe(true);
  });

  it('lista y borra alias', async () => {
    const before = await listAliases(t.db);
    const medrano = before.find((a) => a.aliasNorm === 'DR MEDRANO')!;
    expect(medrano.valor).toBe('Dr. Sergio Octavio Medrano');
    await borrarAlias(ctx, medrano.campo, medrano.aliasNorm);
    expect(await listAliases(t.db)).toHaveLength(before.length - 1);
  });

  it('renombra el perfil con bitácora', async () => {
    await renombrarPerfil(ctx, 'Dra. Responsable');
    expect(await t.db.get('SELECT nombre FROM usuarios WHERE id = ?', [t.adminId])).toEqual({
      nombre: 'Dra. Responsable',
    });
    expect(await consultarBitacora(t.db, { entidad: 'usuario' })).toHaveLength(1);
  });
});

describe('pantalla de catálogos de sistema', () => {
  it('editar una etiqueta protegida muestra el impacto y exige motivo', async () => {
    const user = userEvent.setup();
    const pub = await itemId(t.db, 'institucion', 'PUB');
    await insertAtencionRaw(t, { institucion_id: pub });
    await renderWithApp(<CatalogosSistemaPage />, { t });

    await screen.findByRole('option', { name: 'Institución' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Catálogo' }), 'institucion');
    await user.click(await screen.findByRole('button', { name: 'Editar Público' }));
    const dialog = await screen.findByRole('dialog');
    const etiqueta = within(dialog).getByRole('textbox', { name: 'Etiqueta' });
    await user.clear(etiqueta);
    await user.type(etiqueta, 'Pública');
    expect(await within(dialog).findByText(/aparece en 1 atenciones/)).toBeInTheDocument();

    const guardar = within(dialog).getByRole('button', { name: 'Guardar' });
    expect(guardar).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: /Motivo/ }), 'Ortografía');
    await user.click(guardar);
    await waitFor(async () =>
      expect(await t.db.get('SELECT label FROM catalogo_items WHERE id = ?', [pub])).toEqual({
        label: 'Pública',
      }),
    );
  });
});
