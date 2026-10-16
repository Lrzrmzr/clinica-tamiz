import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { DATOS_ATENCIONES, qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { ChoiceGroup, Field, TextInput } from '@/shared/ui/form';
import { Card, EmptyState, Page, PageHeader, Spinner } from '@/shared/ui/layout';
import { unificarTexto, valoresTexto, type CampoTexto } from './admin.service';

/**
 * Valores de texto libre (§9.6): lista de valores distintos con conteo y
 * unificación de variantes. "Promover a catálogo" se evaluará cuando haya
 * datos suficientes (§2.3); hoy la zona tiene 2 valores de 293.
 */
export default function TextoLibrePage() {
  const { db } = useServices();
  const [campo, setCampo] = useState<CampoTexto>('zona');
  const [sel, setSel] = useState<string[]>([]);
  const [destino, setDestino] = useState('');
  const valores = useQuery({
    queryKey: [...qk.catalogos, 'texto', campo],
    queryFn: () => valoresTexto(db, campo),
  });
  const unificar = useServiceMutation((ctx) => unificarTexto(ctx, campo, sel, destino), {
    invalidate: [qk.catalogos, ...DATOS_ATENCIONES],
    success: (n) => `${n} registros unificados`,
  });
  const toggle = (v: string) => setSel((s) => (s.includes(v) ? s.filter((x) => x !== v) : [...s, v]));

  return (
    <>
      <PageHeader back="/admin" title="Valores de texto libre" />
      <Page>
        <Card>
          <ChoiceGroup
            name="campo"
            columns={2}
            value={campo}
            onChange={(c) => {
              setCampo(c);
              setSel([]);
            }}
            options={[
              { value: 'zona', label: 'Zona' },
              { value: 'medio_referencia_otro', label: 'Medio "Otro"' },
            ]}
          />
        </Card>
        {!valores.data ? (
          <Spinner />
        ) : !valores.data.length ? (
          <EmptyState title="Sin valores capturados" />
        ) : (
          <Card title="Valores distintos">
            <ul className="divide-y divide-slate-100">
              {valores.data.map((v) => (
                <li key={v.valor}>
                  <label className="flex cursor-pointer items-center gap-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-brand-700"
                      checked={sel.includes(v.valor)}
                      onChange={() => toggle(v.valor)}
                    />
                    <span className="flex-1">{v.valor}</span>
                    <span className="text-slate-500">{v.veces}</span>
                  </label>
                </li>
              ))}
            </ul>
            {sel.length > 1 && (
              <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                <Field label={`Unificar ${sel.length} variantes como`}>
                  {(id) => (
                    <TextInput
                      id={id}
                      value={destino}
                      onChange={(e) => setDestino(e.target.value)}
                      placeholder={sel[0]}
                    />
                  )}
                </Field>
                <Button
                  disabled={!destino.trim()}
                  loading={unificar.isPending}
                  onClick={() => unificar.mutate(undefined, { onSuccess: () => setSel([]) })}
                >
                  Unificar
                </Button>
              </div>
            )}
          </Card>
        )}
      </Page>
    </>
  );
}
