import { useState, type ReactNode } from 'react';
import { useServices } from '@/app/services-context';
import { errorMessage } from '@/core/errors/app-error';
import { Button } from '@/shared/ui/Button';
import { Field, TextInput } from '@/shared/ui/form';
import { DEFAULT_ADMIN_NAME } from '@/core/auth/actor';
import { useActor, useRenameActor } from '@/core/auth/session-context';
import { renombrarPerfil } from './admin.service';

/**
 * Primer inicio: mientras el administrador conserve el nombre por defecto se
 * pide el nombre real (saludo del inicio y "Generado por" de los PDF).
 */
export function Bienvenida({ children }: { children: ReactNode }) {
  const actor = useActor();
  if (actor.nombre !== DEFAULT_ADMIN_NAME) return <>{children}</>;
  return <BienvenidaForm />;
}

function BienvenidaForm() {
  const services = useServices();
  const rename = useRenameActor();
  const [nombre, setNombre] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const valid = nombre.trim().length >= 2 && nombre.trim() !== DEFAULT_ADMIN_NAME;

  const save = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await renombrarPerfil(services, nombre);
      rename(nombre.trim());
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full items-center justify-center bg-brand-800 p-6">
      <form
        className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-lg"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Bienvenida</h1>
          <p className="mt-1 text-sm text-slate-600">
            ¿Cómo te llamas? Tu nombre aparecerá en el inicio y en los reportes. Puedes cambiarlo después en
            Administración → Perfil.
          </p>
        </div>
        <Field label="Tu nombre" error={error}>
          {(id) => (
            <TextInput
              id={id}
              autoFocus
              autoComplete="name"
              maxLength={60}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" className="w-full" disabled={!valid} loading={busy}>
          Continuar
        </Button>
      </form>
    </div>
  );
}
