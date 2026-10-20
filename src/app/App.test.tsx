// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fullActor } from '@/core/auth/actor';
import { createTestDb } from '@/test-utils/db';
import { App } from './App';

describe('App', () => {
  it('arranca, muestra la navegación y el inicio', async () => {
    const t = await createTestDb();
    render(<App init={async () => ({ db: t.db, actor: fullActor(t.adminId, t.deviceId, 'Laura') })} />);
    expect(await screen.findByRole('navigation', { name: 'Principal' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Clínica de Tamiz Neonatal' })).toBeInTheDocument();
  });

  it('en el primer inicio pide el nombre y lo usa en el saludo', async () => {
    const t = await createTestDb();
    render(<App init={async () => ({ db: t.db, actor: fullActor(t.adminId, t.deviceId) })} />);
    const input = await screen.findByLabelText('Tu nombre');
    expect(screen.queryByRole('navigation', { name: 'Principal' })).not.toBeInTheDocument();
    await userEvent.type(input, 'Laura Pérez');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Hola, Laura Pérez')).toBeInTheDocument();
    const row = await t.db.get<{ nombre: string }>('SELECT nombre FROM usuarios WHERE id = ?', [t.adminId]);
    expect(row?.nombre).toBe('Laura Pérez');
  });

  it('muestra el error de arranque', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<App init={() => Promise.reject(new Error('BD dañada'))} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('BD dañada');
  });
});
