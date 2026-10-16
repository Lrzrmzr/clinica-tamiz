import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { Can } from '@/core/auth/session';
import { AppError, errorMessage } from '@/core/errors/app-error';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { cx } from '@/shared/ui/cx';
import { Dialog } from '@/shared/ui/Dialog';
import { ChoiceGroup, Field, TextInput } from '@/shared/ui/form';
import { Icon } from '@/shared/ui/icons';
import {
  buscarPediatras,
  crearPediatra,
  getPediatra,
  nombreCompleto,
  type AltaResultado,
  type Sugerencia,
  type Titulo,
} from './pediatras.service';

/**
 * Buscador de pediatras con alta rápida (§2.6): escribe, elige, o agrega uno
 * nuevo sin salir del formulario; si hay nombres parecidos los sugiere.
 */
export function PediatraPicker({
  value,
  onChange,
  invalid,
}: {
  value: string | undefined;
  onChange: (id: string | undefined) => void;
  invalid?: boolean;
}) {
  const { db } = useServices();
  const [query, setQuery] = useState('');
  const [altaOpen, setAltaOpen] = useState(false);

  const selected = useQuery({
    queryKey: [...qk.pediatras, 'one', value],
    queryFn: () => getPediatra(db, value!),
    enabled: !!value,
  });
  const results = useQuery({
    queryKey: [...qk.pediatras, 'buscar', query],
    queryFn: () => buscarPediatras(db, query),
    enabled: !value,
  });

  if (value && selected.data) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg bg-brand-50 px-3 py-2 ring-1 ring-brand-100">
        <span className="font-medium text-brand-800">{nombreCompleto(selected.data)}</span>
        <Button size="sm" variant="ghost" onClick={() => onChange(undefined)}>
          Cambiar
        </Button>
      </div>
    );
  }

  const list = results.data ?? [];
  return (
    <div className="space-y-2">
      <div className="relative">
        <Icon name="search" className="absolute top-3 left-3 text-slate-400" />
        <TextInput
          aria-label="Buscar pediatra"
          placeholder="Buscar pediatra…"
          className="pl-10"
          value={query}
          invalid={invalid}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <ul
        className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg ring-1 ring-slate-200"
        role="listbox"
        aria-label="Pediatras"
      >
        {list.map((s) => (
          <li key={s.pediatra.id}>
            <button
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => onChange(s.pediatra.id)}
              className={cx(
                'w-full px-3 py-2.5 text-left text-sm hover:bg-brand-50',
                s.pediatra.especial && 'text-slate-500 italic',
              )}
            >
              {nombreCompleto(s.pediatra)}
            </button>
          </li>
        ))}
      </ul>
      <Can perm="pediatras.alta_rapida">
        <Button size="sm" variant="secondary" icon="plus" onClick={() => setAltaOpen(true)}>
          {query.trim() ? `Agregar "${query.trim()}"` : 'Agregar pediatra'}
        </Button>
        <AltaPediatraDialog
          open={altaOpen}
          nombreInicial={query.trim()}
          onClose={() => setAltaOpen(false)}
          onCreated={(id) => {
            setAltaOpen(false);
            setQuery('');
            onChange(id);
          }}
        />
      </Can>
    </div>
  );
}

export function AltaPediatraDialog({
  open,
  nombreInicial,
  onClose,
  onCreated,
}: {
  open: boolean;
  nombreInicial: string;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [titulo, setTitulo] = useState<Titulo>(() => (/^dra\b/i.test(nombreInicial) ? 'Dra' : 'Dr'));
  const [nombre, setNombre] = useState(nombreInicial.replace(/^dra?\.?\s+/i, ''));
  const [sugerencias, setSugerencias] = useState<Sugerencia[]>([]);
  const [error, setError] = useState<string>();
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setTitulo(/^dra\b/i.test(nombreInicial) ? 'Dra' : 'Dr');
      setNombre(nombreInicial.replace(/^dra?\.?\s+/i, ''));
      setSugerencias([]);
      setError(undefined);
    }
  }

  const alta = useServiceMutation((ctx, forzar: boolean) => crearPediatra(ctx, { titulo, nombre }, forzar), {
    invalidate: [qk.pediatras, qk.catalogos],
    silent: true,
  });

  const submit = (forzar: boolean) => {
    setError(undefined);
    alta.mutate(forzar, {
      onSuccess: (r: AltaResultado) => {
        if (r.status === 'creado') onCreated(r.pediatra.id);
        else setSugerencias(r.sugerencias);
      },
      onError: (e) => setError(AppError.is(e) && e.issues[0] ? e.issues[0].message : errorMessage(e)),
    });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Agregar pediatra"
      footer={
        sugerencias.length ? (
          <Button variant="secondary" onClick={() => submit(true)} loading={alta.isPending}>
            No, es otra persona: agregar
          </Button>
        ) : (
          <Button onClick={() => submit(false)} loading={alta.isPending} disabled={nombre.trim().length < 2}>
            Agregar
          </Button>
        )
      }
    >
      <ChoiceGroup
        name="titulo"
        ariaLabel="Título"
        columns={2}
        value={titulo}
        onChange={setTitulo}
        options={[
          { value: 'Dr', label: 'Dr.' },
          { value: 'Dra', label: 'Dra.' },
        ]}
      />
      <Field label="Nombre" error={error}>
        {(id) => <TextInput id={id} value={nombre} autoFocus onChange={(e) => setNombre(e.target.value)} />}
      </Field>
      {!!sugerencias.length && (
        <div className="space-y-2">
          <p className="font-medium text-amber-800">¿Quisiste decir…?</p>
          {sugerencias.slice(0, 4).map((s) => (
            <button
              key={s.pediatra.id}
              type="button"
              onClick={() => onCreated(s.pediatra.id)}
              className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left ring-1 ring-amber-200 hover:bg-amber-50"
            >
              <span>{nombreCompleto(s.pediatra)}</span>
              <span className="text-xs text-slate-500">usar este</span>
            </button>
          ))}
        </div>
      )}
    </Dialog>
  );
}
