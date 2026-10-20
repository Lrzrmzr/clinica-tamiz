import { useCallback } from 'react';
import { errorMessage } from '@/core/errors/app-error';
import { fileOutput, type OutputFile, type SaveOutcome } from '@/core/platform/file-output';
import { useToast } from '@/shared/ui/toast-context';

/**
 * Guarda un archivo generado y avisa el resultado: en el dispositivo abre
 * "Guardar como"; en el navegador lo descarga. Cancelar no muestra nada.
 */
export function useSaveFile() {
  const toast = useToast();
  return useCallback(
    async (file: OutputFile | (() => Promise<OutputFile>)): Promise<SaveOutcome | 'error'> => {
      try {
        const f = typeof file === 'function' ? await file() : file;
        const r = await fileOutput.get().save(f);
        if (r === 'saved') toast.success(`Archivo guardado: ${f.name}`);
        else if (r === 'downloaded') toast.success(`Descarga iniciada: ${f.name}`);
        return r;
      } catch (e) {
        toast.error(errorMessage(e));
        return 'error';
      }
    },
    [toast],
  );
}
