// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { fullActor } from '@/core/auth/actor';
import { createTestDb } from '@/test-utils/db';
import { App } from './App';

describe('App', () => {
  it('arranca, muestra la navegación y el inicio', async () => {
    const t = await createTestDb();
    render(<App init={async () => ({ db: t.db, actor: fullActor(t.adminId, t.deviceId) })} />);
    expect(await screen.findByRole('navigation', { name: 'Principal' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Clínica de Tamiz Neonatal' })).toBeInTheDocument();
  });

  it('muestra el error de arranque', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<App init={() => Promise.reject(new Error('BD dañada'))} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('BD dañada');
  });
});
