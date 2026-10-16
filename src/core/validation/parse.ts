import type { z } from 'zod';
import { AppError } from '@/core/errors/app-error';

/** Valida con zod y convierte los errores en AppError('VALIDATION') con detalle por campo. */
export function parseOrThrow<S extends z.ZodTypeAny>(
  schema: S,
  input: unknown,
  message = 'Revisa los datos',
): z.output<S> {
  const r = schema.safeParse(input);
  if (!r.success) {
    throw new AppError(
      'VALIDATION',
      message,
      r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    );
  }
  return r.data as z.output<S>;
}
