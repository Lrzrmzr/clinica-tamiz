import * as XLSX from 'xlsx';
import { isoDate } from '@/core/utils/dates';
import { normalizeText } from '@/core/utils/normalize';

/** Columnas reconocidas (normalizadas). Toleran espacios extra y el formato de 20 o 23 columnas. */
export const COLUMNAS = [
  'FECHA',
  'NUMERO',
  'FOLIO',
  'GENERO',
  'EDAD',
  'PAQUETE',
  'CONTEO',
  'PENDIENTE',
  'FECHA DE CONT',
  'META',
  'CARDIO',
  'AUDI',
  'VISUAL',
  'CADERA',
  'MAMA',
  'ESCOLARIDAD',
  'PAPA',
  'ESCOLARDAD 2',
  'INSTITUCION',
  'REFERIDO',
  'PEDIATRA',
  'ZONA',
  'CONTACTO',
] as const;
export type Columna = (typeof COLUMNAS)[number];

const OBLIGATORIAS: Columna[] = ['FECHA', 'FOLIO', 'GENERO', 'EDAD', 'PAQUETE'];

export type RawValue = string | number | null;

export interface RawRow {
  /** Número de fila en Excel (1-based). */
  fila: number;
  /** Fecha ya convertida a 'YYYY-MM-DD' (o null si no es fecha). */
  fecha: string | null;
  values: Partial<Record<Columna, RawValue>>;
}

export interface ParsedSheet {
  nombre: string;
  columnas: Columna[];
  /** true si trae CONTEO/PENDIENTE (formato de septiembre). */
  conPendiente: boolean;
  rows: RawRow[];
  /** Filas con datos parciales (p. ej. solo fecha o solo folio). */
  incompletas: RawRow[];
}

export interface ParsedWorkbook {
  archivo: string;
  hojas: ParsedSheet[];
  /** Hojas sin encabezado reconocible (tablas dinámicas como "Hoja2"). */
  ignoradas: string[];
}

function excelDate(v: unknown): string | null {
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = XLSX.SSF.parse_date_code(v);
    return d ? isoDate(d.y, d.m, d.d) : null;
  }
  if (v instanceof Date) return isoDate(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === 'string') {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v.trim());
    if (m) return isoDate(Number(m[3]), Number(m[2]), Number(m[1]));
    if (/^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return v.trim();
  }
  return null;
}

const isBlank = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

/**
 * Lee un TABLA_MENSUAL_*.xlsx (§7, paso 2): detecta la fila de encabezados en
 * cada hoja, ignora las que no la tienen, normaliza los nombres de columna y
 * separa filas vacías e incompletas.
 */
export function parseWorkbook(data: ArrayBuffer | Uint8Array, archivo: string): ParsedWorkbook {
  const wb = XLSX.read(data, { type: 'array', cellDates: false });
  const hojas: ParsedSheet[] = [];
  const ignoradas: string[] = [];

  for (const nombre of wb.SheetNames) {
    const ws = wb.Sheets[nombre]!;
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: true,
      blankrows: true,
      defval: null,
    });
    const headerIdx = matrix.findIndex((row) => {
      const cells = (row ?? []).map(normalizeText);
      return cells.includes('FECHA') && cells.includes('FOLIO');
    });
    if (headerIdx < 0) {
      ignoradas.push(nombre);
      continue;
    }
    const header = matrix[headerIdx]!.map(normalizeText);
    const index = new Map<Columna, number>();
    header.forEach((h, i) => {
      if ((COLUMNAS as readonly string[]).includes(h) && !index.has(h as Columna)) index.set(h as Columna, i);
    });
    const rows: RawRow[] = [];
    const incompletas: RawRow[] = [];
    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const src = matrix[r] ?? [];
      const values: RawRow['values'] = {};
      for (const [col, i] of index) {
        const v = src[i];
        values[col] = isBlank(v) ? null : typeof v === 'number' ? v : String(v);
      }
      const row: RawRow = { fila: r + 1, fecha: excelDate(values.FECHA), values };
      const filled = Object.entries(values).filter(([k, v]) => v !== null && k !== 'NUMERO');
      if (filled.length === 0) continue;
      if (OBLIGATORIAS.some((c) => values[c] === null || values[c] === undefined)) incompletas.push(row);
      else rows.push(row);
    }
    hojas.push({
      nombre,
      columnas: [...index.keys()],
      conPendiente: index.has('PENDIENTE'),
      rows,
      incompletas,
    });
  }
  return { archivo, hojas, ignoradas };
}
