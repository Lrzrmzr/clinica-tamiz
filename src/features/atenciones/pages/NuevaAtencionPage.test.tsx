// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { clock } from '@/core/utils/clock';
import { renderWithApp } from '@/test-utils/render';
import NuevaAtencionPage from './NuevaAtencionPage';

beforeAll(() => {
  // jsdom no implementa <dialog>.showModal ni scrollIntoView
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  Element.prototype.scrollIntoView ??= () => {};
  window.scrollTo = () => {};
});
beforeEach(() => clock.set(() => new Date(2026, 9, 15, 12)));
afterEach(() => clock.reset());

const pick = async (user: ReturnType<typeof userEvent.setup>, group: string, option: string) =>
  user.click(
    within(await screen.findByRole('radiogroup', { name: group })).getByRole('radio', { name: option }),
  );

describe('Nueva atención', () => {
  it('captura completa: precarga estudios del paquete, pendientes en < 1 mes y guarda', async () => {
    const user = userEvent.setup();
    const { t, pathname } = await renderWithApp(<NuevaAtencionPage />);
    expect(await screen.findByText('Folio sugerido 3359')).toBeInTheDocument();

    await pick(user, 'Género', 'Femenino');
    await pick(user, 'Edad del bebé', '< 1 mes');
    await pick(user, 'Paquete', 'Paquete 4');
    // Visual y cadera se sugieren como pendientes en < 1 mes
    expect(screen.getAllByRole('button', { name: /Estado: pendiente/ })).toHaveLength(2);

    await pick(user, 'Edad de la madre', '26 a 30');
    await pick(user, 'Escolaridad de la madre', 'Licenciatura');
    await user.click(screen.getByRole('button', { name: 'No proporcionado' }));
    await pick(user, 'Institución', 'Público');
    await pick(user, 'Medio de referencia', 'Pediatra');
    await user.type(screen.getByRole('textbox', { name: 'Buscar pediatra' }), 'jazmin');
    await user.click(await screen.findByRole('option', { name: 'Dra. Jazmín Cárdenas' }));

    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(pathname()).toBe('/atenciones'));

    const row = await t.db.get<{ folio: number; pendientes: number }>(
      `SELECT a.folio, (SELECT COUNT(*) FROM atencion_estudios WHERE atencion_id = a.id AND estado = 'pendiente') AS pendientes
         FROM atenciones a`,
    );
    expect(row).toEqual({ folio: 3359, pendientes: 2 });
  });

  it('marca los campos obligatorios faltantes', async () => {
    const user = userEvent.setup();
    await renderWithApp(<NuevaAtencionPage />);
    await user.click(await screen.findByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Revisa los campos marcados')).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Género' })).toHaveAttribute('aria-invalid', 'true');
  });
});
