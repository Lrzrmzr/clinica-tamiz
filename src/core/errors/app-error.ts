export type AppErrorCode =
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION'
  | 'CONFLICT'
  | 'PROTECTED'
  | 'IN_USE'
  | 'CONFIRMATION_REQUIRED'
  | 'IMPORT'
  | 'BACKUP';

export interface FieldIssue {
  field: string;
  message: string;
}

/**
 * Error de dominio con código estable. La UI decide cómo mostrarlo según el
 * código; los mensajes ya vienen en español para el usuario final.
 */
export class AppError extends Error {
  constructor(
    readonly code: AppErrorCode,
    message: string,
    readonly issues: FieldIssue[] = [],
  ) {
    super(message);
    this.name = 'AppError';
  }

  static is(err: unknown, code?: AppErrorCode): err is AppError {
    return err instanceof AppError && (code === undefined || err.code === code);
  }
}

/** Mensaje legible para cualquier error. */
export function errorMessage(err: unknown): string {
  if (err instanceof AppError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Ocurrió un error inesperado';
}
