export interface Migration {
  /** Número creciente y único. Nunca se reutiliza ni se modifica una migración publicada. */
  version: number;
  name: string;
  up: string;
}
