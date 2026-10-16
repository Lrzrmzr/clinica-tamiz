import type { Db } from '@/core/db/adapter';
import type { WeekOptions } from '@/core/utils/weeks';
import type { FactFilter } from './facts';
import type { ReportDocument } from './types';

export type PeriodKind = 'semana' | 'mes' | 'rango' | 'comparativo' | 'ninguno';

export interface ReportParams {
  desde: string;
  hasta: string;
  /** Descripción legible del periodo ("Semana 2 · 3 al 9 de oct 2026"). */
  periodoLabel: string;
  filtros?: FactFilter;
  /** Segundo periodo para R9. */
  comparar?: { desde: string; hasta: string; periodoLabel: string };
}

export interface ReportBuildContext {
  db: Db;
  weekOptions: WeekOptions;
}

export interface ReportDefinition {
  id: string;
  nombre: string;
  descripcion: string;
  periodo: PeriodKind;
  build(ctx: ReportBuildContext, params: ReportParams): Promise<ReportDocument>;
}
