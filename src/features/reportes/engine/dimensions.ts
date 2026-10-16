import { DIAS_SEMANA, formatMonth, parseIsoDate } from '@/core/utils/dates';
import { weekOf, type WeekOptions } from '@/core/utils/weeks';
import { GRUPO_METABOLICO } from '@/features/catalogos/catalogos.types';
import type { Fact } from './facts';

/** Valor de agrupación: clave estable, etiqueta y orden de presentación. */
export interface Bucket {
  key: string;
  label: string;
  order: number;
}

export interface DimContext {
  weekOptions: WeekOptions;
}

export interface Dimension {
  label: string;
  /** Una atención puede caer en varios grupos (p. ej. la dimensión "estudio"). */
  multi?: boolean;
  values(f: Fact, ctx: DimContext): Bucket[];
}

const one = (b: Bucket): Bucket[] => [b];
const fromDim = (d: { id: string; label: string; order: number }): Bucket[] =>
  one({ key: d.id, label: d.label, order: d.order });

/**
 * Lista blanca de dimensiones del constructor de reportes (§6.3). El usuario
 * solo elige claves de este objeto; nunca se construye SQL ni código con
 * texto del usuario.
 */
export const DIMENSIONS = {
  genero: { label: 'Género', values: (f) => fromDim(f.genero) },
  rangoEdad: { label: 'Edad del bebé', values: (f) => fromDim(f.rangoEdad) },
  paquete: { label: 'Paquete', values: (f) => fromDim(f.paquete) },
  estudio: {
    label: 'Estudio',
    multi: true,
    values: (f) => f.estudios.map((e) => ({ key: e.estudioId, label: e.label, order: e.order })),
  },
  metabolico: {
    label: 'Metabólico',
    values: (f) => {
      const m = f.estudios.find((e) => e.grupo === GRUPO_METABOLICO);
      return one(
        m ? { key: m.code, label: m.code, order: m.order } : { key: 'NINGUNO', label: 'Ninguno', order: 0 },
      );
    },
  },
  madreEdad: { label: 'Edad de la madre', values: (f) => fromDim(f.madreEdad) },
  madreEscolaridad: { label: 'Escolaridad de la madre', values: (f) => fromDim(f.madreEscolaridad) },
  padreEdad: { label: 'Edad del padre', values: (f) => fromDim(f.padreEdad) },
  padreEscolaridad: { label: 'Escolaridad del padre', values: (f) => fromDim(f.padreEscolaridad) },
  institucion: { label: 'Institución', values: (f) => fromDim(f.institucion) },
  medio: { label: 'Medio de referencia', values: (f) => fromDim(f.medio) },
  pediatra: {
    label: 'Pediatra',
    values: (f) =>
      one(
        f.pediatra
          ? { key: f.pediatra.id, label: f.pediatra.label, order: f.pediatra.order }
          : { key: 'NA', label: '(sin pediatra)', order: 99 },
      ),
  },
  zona: {
    label: 'Zona',
    values: (f) =>
      one({ key: f.zona?.trim().toUpperCase() || 'NA', label: f.zona?.trim() || '(sin zona)', order: 0 }),
  },
  semana: {
    label: 'Semana',
    values: (f, ctx) => {
      const w = weekOf(f.fecha, ctx.weekOptions);
      return one({
        key: `${w.month}-S${w.index}`,
        label: `S${w.index}`,
        order: Number(w.month.replace('-', '')) * 10 + w.index,
      });
    },
  },
  mes: {
    label: 'Mes',
    values: (f) => {
      const m = f.fecha.slice(0, 7);
      return one({ key: m, label: formatMonth(m), order: Number(m.replace('-', '')) });
    },
  },
  diaSemana: {
    label: 'Día de la semana',
    values: (f) => {
      const d = parseIsoDate(f.fecha).getDay();
      const name = DIAS_SEMANA[d]!;
      return one({ key: String(d), label: name[0]!.toUpperCase() + name.slice(1), order: (d + 1) % 7 });
    },
  },
} as const satisfies Record<string, Dimension>;

export type DimensionKey = keyof typeof DIMENSIONS;

export function isDimensionKey(k: string): k is DimensionKey {
  return Object.hasOwn(DIMENSIONS, k);
}

export const METRICS = {
  atenciones: { label: 'Atenciones' },
  realizados: { label: 'Estudios realizados' },
  pendientes: { label: 'Estudios pendientes' },
} as const;
export type MetricKey = keyof typeof METRICS;

/**
 * Valor de la métrica para una atención (y, si la dimensión es "estudio",
 * para un estudio concreto de esa atención).
 */
export function metricValue(f: Fact, metric: MetricKey, estudioKey?: string): number {
  const estudios = estudioKey ? f.estudios.filter((e) => e.estudioId === estudioKey) : f.estudios;
  switch (metric) {
    case 'atenciones':
      return estudioKey ? (estudios.length ? 1 : 0) : 1;
    case 'realizados':
      return estudios.filter((e) => e.estado === 'realizado').length;
    case 'pendientes':
      return estudios.filter((e) => e.estado === 'pendiente').length;
  }
}
