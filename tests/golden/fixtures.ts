import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Los Excel originales contienen datos de salud de menores y no se versionan.
 * Las pruebas golden los buscan en la raíz del proyecto (o en GOLDEN_DIR) y
 * se omiten si no están.
 */
const DIR = process.env.GOLDEN_DIR ?? resolve(__dirname, '../..');

export const GOLDEN_FILES = {
  septiembre: 'TABLA MENSUAL SEPTIEMBRE (2) (1).xlsx',
  octubre: 'TABLA MENSUAL OCTUBRE filtro (1).xlsx',
} as const;

export const goldenAvailable = Object.values(GOLDEN_FILES).every((f) => existsSync(resolve(DIR, f)));

export function readGolden(name: keyof typeof GOLDEN_FILES): Uint8Array {
  return readFileSync(resolve(DIR, GOLDEN_FILES[name]));
}
