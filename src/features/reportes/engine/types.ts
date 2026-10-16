/** Documento de reporte independiente del medio (§6.6): pantalla, PDF, Excel y CSV lo consumen. */
export type CellValue = string | number | null;

export interface ReportColumn {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  /** Formato numérico de la columna. */
  format?: 'int' | 'pct' | 'delta';
}

export type Row = Record<string, CellValue>;

export interface ChartSpec {
  type: 'bar' | 'hbar' | 'pie' | 'line' | 'stacked';
  categories: string[];
  series: { name: string; data: number[] }[];
}

export type ReportSection =
  | { kind: 'kpis'; items: { label: string; value: number; delta?: number | null }[] }
  | {
      kind: 'table';
      title: string;
      columns: ReportColumn[];
      rows: Row[];
      totals?: Row;
      /** Pinta las celdas numéricas como mapa de calor (R6). */
      heatmap?: boolean;
      /** Columnas que caben en media página: se pueden mostrar de dos en dos. */
      compact?: boolean;
    }
  | { kind: 'chart'; title: string; spec: ChartSpec }
  | { kind: 'text'; text: string }
  | { kind: 'pagebreak' };

export interface ReportDocument {
  title: string;
  subtitle: string;
  orientation: 'portrait' | 'landscape';
  sections: ReportSection[];
}
