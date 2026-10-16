import * as XLSX from 'xlsx';
import { parseIsoDate } from '@/core/utils/dates';
import { normalizeText } from '@/core/utils/normalize';
import { weeksOfIsoMonth, type WeekOptions } from '@/core/utils/weeks';
import { GRUPO_METABOLICO } from '@/features/catalogos/catalogos.types';
import type { Fact, FactEstudio } from '../engine/facts';
import { enVisita } from '../engine/sections';

/** Columnas del Excel actual, en su orden (§1.2). */
export const EXCEL_COLUMNS = [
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

export const COLUMNAS_CONTEO = ['CONTEO', 'PENDIENTE', 'FECHA DE CONT'] as const;
export const INDICADORES = ['CARDIO', 'AUDI', 'VISUAL', 'CADERA'] as const;

export interface CompatOptions {
  /** Incluir CONTEO, PENDIENTE y FECHA DE CONT (formato de septiembre). */
  incluirConteo: boolean;
  /** 'incluido' = 1 si el estudio está en la atención; 'realizado' = solo si ya se hizo (§6.5). */
  indicadores: 'incluido' | 'realizado';
}

export type ExcelRow = Record<(typeof EXCEL_COLUMNS)[number], string | number | Date | null>;

/** Nombre corto del estudio para la etiqueta de combinaciones: "Tamiz de cadera" → "CADERA". */
export function nombreCorto(e: Pick<FactEstudio, 'label'>): string {
  return normalizeText(e.label).replace(/^TAMIZ (DE )?/, '');
}

/** Etiqueta del paquete; en selección libre se genera: "TAMIZ AUDITIVO + CADERA" (§2.8). */
export function etiquetaPaquete(f: Fact): string {
  if (!f.paquete.seleccionLibre) return f.paquete.exportLabel;
  const activos = f.estudios.filter((e) => e.estado !== 'cancelado');
  return activos.length ? `TAMIZ ${activos.map(nombreCorto).join(' + ')}` : f.paquete.exportLabel;
}

const asNumberIfZero = (v: string) => (v === '0' ? 0 : v);

/** Una atención en el formato de fila del Excel actual (§6.5, tabla de mapeo). */
export function toExcelRow(f: Fact, opts: CompatOptions): ExcelRow {
  const cuenta = (e: FactEstudio) =>
    opts.indicadores === 'incluido' ? e.estado !== 'cancelado' : e.estado === 'realizado';
  const indicador = (col: string) => (f.estudios.some((e) => e.excelCol === col && cuenta(e)) ? 1 : 0);
  const meta = f.estudios.find((e) => e.grupo === GRUPO_METABOLICO && cuenta(e));
  const referido = f.medioOtro ? normalizeText(f.medioOtro) : f.medio.exportLabel;
  return {
    FECHA: parseIsoDate(f.fecha),
    NUMERO: f.numero,
    FOLIO: f.folio,
    GENERO: f.genero.exportLabel,
    EDAD: f.rangoEdad.exportLabel,
    PAQUETE: etiquetaPaquete(f),
    CONTEO: f.estudios.filter(enVisita).length,
    PENDIENTE: f.estudios.filter((e) => e.estado === 'pendiente').length,
    'FECHA DE CONT': f.estudios.filter((e) => e.estado === 'realizado' && e.fechaRealizado).length,
    META: meta ? meta.code : 0,
    CARDIO: indicador('CARDIO'),
    AUDI: indicador('AUDI'),
    VISUAL: indicador('VISUAL'),
    CADERA: indicador('CADERA'),
    MAMA: asNumberIfZero(f.madreEdad.exportLabel),
    ESCOLARIDAD: asNumberIfZero(f.madreEscolaridad.exportLabel),
    PAPA: asNumberIfZero(f.padreEdad.exportLabel),
    'ESCOLARDAD 2': asNumberIfZero(f.padreEscolaridad.exportLabel),
    INSTITUCION: f.institucion.exportLabel,
    REFERIDO: referido,
    PEDIATRA: f.pediatra ? f.pediatra.exportLabel : null,
    ZONA: f.zona,
    CONTACTO: f.contacto,
  };
}

export function columnsFor(opts: CompatOptions): string[] {
  return EXCEL_COLUMNS.filter(
    (c) => opts.incluirConteo || !(COLUMNAS_CONTEO as readonly string[]).includes(c),
  );
}

const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

/**
 * Libro con una hoja por semana de la clínica (SEM 1, SEM 2…) y las
 * columnas del archivo actual. Si el periodo abarca varios meses, la hoja
 * lleva el mes ("OCT SEM 1").
 */
export function buildCompatWorkbook(
  facts: Fact[],
  opts: CompatOptions,
  weekOptions: WeekOptions,
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const cols = columnsFor(opts);
  const months = [...new Set(facts.map((f) => f.fecha.slice(0, 7)))].sort();
  const multi = months.length > 1;

  for (const month of months) {
    for (const w of weeksOfIsoMonth(month, weekOptions)) {
      const rows = facts.filter((f) => f.fecha >= w.from && f.fecha <= w.to);
      if (!rows.length) continue;
      const data = rows.map((f) => {
        const r = toExcelRow(f, opts);
        return cols.map((c) => r[c as keyof ExcelRow]);
      });
      const ws = XLSX.utils.aoa_to_sheet([cols, ...data], { cellDates: true, dateNF: 'dd/mm/yyyy' });
      ws['!cols'] = cols.map((c) => ({
        wch: c === 'PAQUETE' ? 32 : c === 'PEDIATRA' ? 28 : c === 'FECHA' ? 11 : Math.max(7, c.length + 2),
      }));
      ws['!autofilter'] = {
        ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: data.length, c: cols.length - 1 } }),
      };
      const name = `${multi ? `${MESES[Number(month.slice(5)) - 1]} ` : ''}SEM ${w.index}`;
      XLSX.utils.book_append_sheet(wb, ws, name);
    }
  }
  if (!wb.SheetNames.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([cols]), 'SEM 1');
  return wb;
}

export function workbookBytes(wb: XLSX.WorkBook): Uint8Array {
  return new Uint8Array(
    XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true }) as ArrayBuffer,
  );
}
