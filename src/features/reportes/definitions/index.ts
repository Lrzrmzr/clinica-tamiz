import type { ReportDefinition } from '../engine/registry';
import { r1Semanal, r2Mensual } from './r1-r2';
import {
  r3Estudios,
  r4Pediatras,
  r5Medios,
  r6Sociodemografico,
  r7Pendientes,
  r8Listado,
  r9Comparativo,
} from './r3-r9';

/** Registro de reportes predefinidos (§6.2). Agregar uno es escribir su `build`. */
export const REPORTS: readonly ReportDefinition[] = [
  r1Semanal,
  r2Mensual,
  r3Estudios,
  r4Pediatras,
  r5Medios,
  r6Sociodemografico,
  r7Pendientes,
  r8Listado,
  r9Comparativo,
];

export function getReport(id: string): ReportDefinition | undefined {
  return REPORTS.find((r) => r.id === id);
}
