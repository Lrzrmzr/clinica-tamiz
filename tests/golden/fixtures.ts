import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SeedFile } from '@/core/db/seed/seed-types';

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

/**
 * El seed versionado usa pediatras ficticios. El catálogo real de la clínica
 * (con los alias tal como vienen en los Excel) vive solo en local, ignorado
 * por git, junto al seed versionado.
 */
const REAL_SEED = resolve(__dirname, '../../src/core/db/seed/catalogos-seed.real.json');

export const goldenAvailable =
  existsSync(REAL_SEED) && Object.values(GOLDEN_FILES).every((f) => existsSync(resolve(DIR, f)));

export function readRealSeed(): SeedFile {
  return JSON.parse(readFileSync(REAL_SEED, 'utf-8')) as SeedFile;
}

export function readGolden(name: keyof typeof GOLDEN_FILES): Uint8Array {
  return readFileSync(resolve(DIR, GOLDEN_FILES[name]));
}
