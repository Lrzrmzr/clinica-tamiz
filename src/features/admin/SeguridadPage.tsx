import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { errorMessage } from '@/core/errors/app-error';
import { establecerPin, pinActivo, quitarPin } from '@/core/security/pin';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { Field, Select, TextInput } from '@/shared/ui/form';
import { Alert, Card, Page, PageHeader } from '@/shared/ui/layout';
import { SettingsForm } from './components/SettingsForm';

const digits = (v: string) => v.replace(/\D/g, '').slice(0, 8);

/** Seguridad (§9.6 y §10): PIN de bloqueo y tiempo de bloqueo automático. */
export default function SeguridadPage() {
  const { db } = useServices();
  const qc = useQueryClient();
  const activo = useQuery({ queryKey: [...qk.settings, 'pin'], queryFn: () => pinActivo(db) });
  const [actual, setActual] = useState('');
  const [nuevo, setNuevo] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string>();
  const done = async () => {
    setActual('');
    setNuevo('');
    setConfirm('');
    setError(undefined);
    await qc.invalidateQueries({ queryKey: qk.settings });
  };
  const guardar = useServiceMutation((ctx) => establecerPin(ctx, nuevo, actual || undefined), {
    success: 'PIN guardado',
    silent: true,
  });
  const quitar = useServiceMutation((ctx) => quitarPin(ctx, actual), {
    success: 'PIN desactivado',
    silent: true,
  });

  return (
    <>
      <PageHeader back="/admin" title="Seguridad" />
      <Page>
        <Card title="PIN de bloqueo" className="space-y-3">
          <p className="text-sm text-slate-600">
            Protege la app si otra persona toma el dispositivo. Se pide al abrirla y al volver después de un
            tiempo. No es un inicio de sesión.
          </p>
          {error && <Alert>{error}</Alert>}
          {activo.data && (
            <Field label="PIN actual">
              {(id) => (
                <TextInput
                  id={id}
                  type="password"
                  inputMode="numeric"
                  value={actual}
                  onChange={(e) => setActual(digits(e.target.value))}
                />
              )}
            </Field>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Field label={activo.data ? 'PIN nuevo' : 'PIN (4 a 8 dígitos)'}>
              {(id) => (
                <TextInput
                  id={id}
                  type="password"
                  inputMode="numeric"
                  value={nuevo}
                  onChange={(e) => setNuevo(digits(e.target.value))}
                />
              )}
            </Field>
            <Field label="Confirmar" error={confirm && confirm !== nuevo ? 'No coincide' : undefined}>
              {(id) => (
                <TextInput
                  id={id}
                  type="password"
                  inputMode="numeric"
                  value={confirm}
                  onChange={(e) => setConfirm(digits(e.target.value))}
                />
              )}
            </Field>
          </div>
          <div className="flex gap-2">
            <Button
              disabled={nuevo.length < 4 || nuevo !== confirm}
              loading={guardar.isPending}
              onClick={() =>
                guardar.mutate(undefined, { onSuccess: done, onError: (e) => setError(errorMessage(e)) })
              }
            >
              {activo.data ? 'Cambiar PIN' : 'Activar PIN'}
            </Button>
            {activo.data && (
              <Button
                variant="ghost"
                disabled={!actual}
                loading={quitar.isPending}
                onClick={() =>
                  quitar.mutate(undefined, { onSuccess: done, onError: (e) => setError(errorMessage(e)) })
                }
              >
                Desactivar PIN
              </Button>
            )}
          </div>
        </Card>
        <SettingsForm keys={['seguridad.bloqueo_minutos']}>
          {(v, set) => (
            <Field label="Bloquear al volver después de">
              {(id) => (
                <Select
                  id={id}
                  value={v['seguridad.bloqueo_minutos']}
                  onChange={(e) => set('seguridad.bloqueo_minutos', e.target.value)}
                >
                  {[0, 1, 5, 15, 30].map((m) => (
                    <option key={m} value={String(m)}>
                      {m === 0 ? 'Inmediatamente' : `${m} minutos`}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
        </SettingsForm>
      </Page>
    </>
  );
}
