import type { ReportDefinition } from '../engine/registry';
import { r1Semanal, r2Mensual } from './r1-r2';

/** Registro de reportes predefinidos (§6.2). Agregar uno es escribir su `build`. */
export const REPORTS: readonly ReportDefinition[] = [r1Semanal, r2Mensual];

export function getReport(id: string): ReportDefinition | undefined {
  return REPORTS.find((r) => r.id === id);
}
