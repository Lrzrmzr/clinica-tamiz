import { useState } from 'react';
import { qk } from '@/app/query-keys';
import { useActor, useRenameActor } from '@/core/auth/session-context';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { Field, TextInput } from '@/shared/ui/form';
import { Card, Page, PageHeader } from '@/shared/ui/layout';
import { renombrarPerfil } from './admin.service';

/** Perfil (§9.6): nombre del administrador que aparece en "Generado por". */
export default function PerfilPage() {
  const actor = useActor();
  const rename = useRenameActor();
  const [nombre, setNombre] = useState(actor.nombre);
  const save = useServiceMutation(
    async (ctx) => {
      await renombrarPerfil(ctx, nombre);
      rename(nombre.trim());
    },
    { invalidate: [qk.bitacora], success: 'Nombre guardado' },
  );
  return (
    <>
      <PageHeader back="/admin" title="Perfil" />
      <Page>
        <Card className="space-y-3">
          <Field label="Nombre" hint="Aparece en los reportes PDF como 'Generado por'">
            {(id) => (
              <TextInput id={id} value={nombre} maxLength={60} onChange={(e) => setNombre(e.target.value)} />
            )}
          </Field>
          <p className="text-xs text-slate-500">Rol: Administrador · Permisos: {actor.permisos.size}</p>
          <Button
            disabled={nombre.trim() === actor.nombre}
            loading={save.isPending}
            onClick={() => save.mutate(undefined)}
          >
            Guardar
          </Button>
        </Card>
      </Page>
    </>
  );
}
