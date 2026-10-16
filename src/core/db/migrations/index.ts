import { m001Initial } from './001_initial';
import type { Migration } from './types';

/** Lista ordenada de migraciones. Solo se agregan al final. */
export const MIGRATIONS: readonly Migration[] = [m001Initial];
