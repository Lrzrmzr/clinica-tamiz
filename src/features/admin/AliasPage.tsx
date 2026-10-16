import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { normalizeText } from '@/core/utils/normalize';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { Select, TextInput } from '@/shared/ui/form';
import { Card, Page, PageHeader, Spinner } from '@/shared/ui/layout';
import { borrarAlias, listAliases } from './admin.service';

/** Alias que usa el importador de Excel (§9.6). */
export default function AliasPage() {
  const { db } = useServices();
  const [campo, setCampo] = useState('');
  const [q, setQ] = useState('');
  const list = useQuery({ queryKey: [...qk.catalogos, 'alias'], queryFn: () => listAliases(db) });
  const borrar = useServiceMutation(
    (ctx, a: { campo: string; aliasNorm: string }) => borrarAlias(ctx, a.campo, a.aliasNorm),
    {
      invalidate: [qk.catalogos],
    },
  );
  const campos = useMemo(() => [...new Set(list.data?.map((a) => a.campo))], [list.data]);
  const filtered = (list.data ?? []).filter(
    (a) =>
      (!campo || a.campo === campo) &&
      (!q || a.aliasNorm.includes(normalizeText(q)) || normalizeText(a.valor).includes(normalizeText(q))),
  );

  return (
    <>
      <PageHeader
        back="/admin"
        title="Alias de importación"
        subtitle={list.data ? `${list.data.length} alias` : undefined}
      />
      <Page>
        <Card className="grid grid-cols-2 gap-2">
          <Select aria-label="Campo" value={campo} onChange={(e) => setCampo(e.target.value)}>
            <option value="">Todos los campos</option>
            {campos.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <TextInput
            aria-label="Buscar"
            placeholder="Buscar…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </Card>
        {!list.data ? (
          <Spinner />
        ) : (
          <Card className="p-0">
            <ul className="divide-y divide-slate-100 text-sm">
              {filtered.slice(0, 300).map((a) => (
                <li key={`${a.campo}|${a.aliasNorm}`} className="flex items-center gap-2 px-4 py-2">
                  <span className="w-28 shrink-0 text-xs text-slate-500">{a.campo}</span>
                  <span className="min-w-0 flex-1">
                    <span className="font-mono text-xs">"{a.aliasNorm}"</span> → {a.valor}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="trash"
                    aria-label="Borrar alias"
                    onClick={() => borrar.mutate(a)}
                  />
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Page>
    </>
  );
}
