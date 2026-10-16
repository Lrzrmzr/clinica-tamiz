import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useServices } from '@/app/services-context';
import { AppError, errorMessage } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { useToast } from '@/shared/ui/toast-context';

/**
 * Mutación que recibe el contexto de servicios, invalida las consultas
 * indicadas y muestra el error en un toast. Los errores de validación y de
 * confirmación se dejan al formulario (no se muestran como toast).
 */
export function useServiceMutation<TVars, TResult>(
  fn: (ctx: ServiceContext, vars: TVars) => Promise<TResult>,
  opts: {
    invalidate?: readonly QueryKey[];
    success?: string | ((r: TResult) => string);
    /** El componente muestra el error por su cuenta (sin toast). */
    silent?: boolean;
  } = {},
) {
  const ctx = useServices();
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (vars: TVars) => fn(ctx, vars),
    onSuccess: async (result) => {
      await Promise.all((opts.invalidate ?? []).map((queryKey) => qc.invalidateQueries({ queryKey })));
      if (opts.success) toast.success(typeof opts.success === 'string' ? opts.success : opts.success(result));
    },
    onError: (err) => {
      if (opts.silent) return;
      if (AppError.is(err, 'VALIDATION') && err.issues.length) return;
      if (AppError.is(err, 'CONFIRMATION_REQUIRED')) return;
      toast.error(errorMessage(err));
    },
  });
}
