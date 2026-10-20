import { useState } from 'react';
import { useActor } from '@/core/auth/session-context';
import { Can } from '@/core/auth/session';
import { errorMessage } from '@/core/errors/app-error';
import { fileOutput, safeFileName, type OutputFile } from '@/core/platform/file-output';
import { clock } from '@/core/utils/clock';
import { useSettings } from '@/features/catalogos/hooks';
import { useSaveFile } from '@/shared/hooks/useSaveFile';
import { Button } from '@/shared/ui/Button';
import { useToast } from '@/shared/ui/toast-context';
import type { ReportDocument } from '../engine/types';

export interface ExtraExport {
  label: string;
  build: () => Promise<OutputFile>;
}

type Action = 'pdf' | 'print' | 'share' | 'xlsx' | 'csv' | string;

/** Barra de exportación: PDF, imprimir, compartir, Excel y CSV (§6.5). */
export function ExportBar({ doc, extras = [] }: { doc: ReportDocument; extras?: ExtraExport[] }) {
  const actor = useActor();
  const settings = useSettings();
  const toast = useToast();
  const saveFile = useSaveFile();
  const [busy, setBusy] = useState<Action | null>(null);
  const out = fileOutput.get();
  const base = `${doc.title} ${doc.subtitle}`;

  const pdf = async (): Promise<OutputFile> => {
    const { renderPdf } = await import('../renderers/pdf');
    const s = settings.data ?? {};
    const data = await renderPdf(doc, {
      clinica: s['clinica.nombre'] ?? 'Clínica',
      direccion: s['clinica.direccion'] || undefined,
      logo: s['clinica.logo'] || undefined,
      generadoPor: actor.nombre,
      generadoEn: clock.nowIso(),
    });
    return { name: safeFileName(base, 'pdf'), mime: 'application/pdf', data };
  };

  const run = async (action: Action, fn: () => Promise<void>) => {
    setBusy(action);
    try {
      await fn();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Can perm="reportes.exportar">
      <div className="flex flex-wrap gap-2 print:hidden">
        <Button
          size="sm"
          icon="file"
          loading={busy === 'pdf'}
          onClick={() => run('pdf', async () => void (await saveFile(pdf)))}
        >
          PDF
        </Button>
        <Button
          size="sm"
          variant="secondary"
          icon="printer"
          loading={busy === 'print'}
          onClick={() => run('print', async () => out.print(await pdf()))}
        >
          Imprimir
        </Button>
        {out.share && (
          <Button
            size="sm"
            variant="secondary"
            icon="share"
            loading={busy === 'share'}
            onClick={() => run('share', async () => out.share!(await pdf()))}
          >
            Compartir
          </Button>
        )}
        {extras.map((x) => (
          <Button
            key={x.label}
            size="sm"
            variant="secondary"
            icon="download"
            loading={busy === x.label}
            onClick={() => run(x.label, async () => void (await saveFile(x.build)))}
          >
            {x.label}
          </Button>
        ))}
      </div>
    </Can>
  );
}
