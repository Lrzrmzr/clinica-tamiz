// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import type { Actor } from './actor';
import { Can, RequirePerm, SessionProvider } from './session';

const actor: Actor = { id: 'u', nombre: 'Captura', deviceId: 'd', permisos: new Set(['atenciones.crear']) };

describe('<Can> y <RequirePerm>', () => {
  it('muestra u oculta según los permisos del actor', () => {
    render(
      <SessionProvider actor={actor}>
        <Can perm="atenciones.crear">
          <button>Nueva</button>
        </Can>
        <Can perm="catalogos.editar" fallback={<span>sin acceso</span>}>
          <button>Editar catálogo</button>
        </Can>
      </SessionProvider>,
    );
    expect(screen.getByRole('button', { name: 'Nueva' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar catálogo' })).not.toBeInTheDocument();
    expect(screen.getByText('sin acceso')).toBeInTheDocument();
  });

  it('RequirePerm bloquea la ruta sin permiso', () => {
    render(
      <SessionProvider actor={actor}>
        <RequirePerm perm="bitacora.ver">
          <h1>Bitácora</h1>
        </RequirePerm>
      </SessionProvider>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('No tienes permiso');
  });
});
