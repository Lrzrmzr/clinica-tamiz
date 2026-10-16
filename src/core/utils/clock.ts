/**
 * Reloj inyectable: toda la app obtiene "ahora" de aquí para que las pruebas
 * puedan fijar la fecha sin mocks globales.
 */
let current: () => Date = () => new Date();

export const clock = {
  now: (): Date => current(),
  /** Marca de tiempo ISO-8601 en UTC (auditoría, bitácora). */
  nowIso: (): string => current().toISOString(),
  set(fn: () => Date): void {
    current = fn;
  },
  reset(): void {
    current = () => new Date();
  },
};
