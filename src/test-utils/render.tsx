import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AppProviders } from '@/app/AppProviders';
import { fullActor } from '@/core/auth/actor';
import { createTestDb, type TestDb } from './db';

function LocationProbe() {
  const location = useLocation();
  return (
    <output data-testid="location" hidden>
      {location.pathname}
    </output>
  );
}

/**
 * Renderiza una pantalla con BD en memoria, actor administrador y router.
 * Usa MemoryRouter (no el data router) porque este último choca con el
 * AbortSignal de jsdom al navegar.
 */
export async function renderWithApp(
  element: ReactNode,
  opts: { path?: string; route?: string; t?: TestDb } = {},
) {
  const t = opts.t ?? (await createTestDb());
  const utils = render(
    <AppProviders runtime={{ db: t.db, actor: fullActor(t.adminId, t.deviceId) }}>
      <MemoryRouter initialEntries={[opts.route ?? '/']}>
        <LocationProbe />
        <Routes>
          <Route path={opts.path ?? '/'} element={element} />
          <Route path="*" element={<div>otra ruta</div>} />
        </Routes>
      </MemoryRouter>
    </AppProviders>,
  );
  const pathname = () => utils.getByTestId('location').textContent;
  return { ...utils, t, pathname };
}
