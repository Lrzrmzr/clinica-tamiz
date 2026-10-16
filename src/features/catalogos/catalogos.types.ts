export const CATALOGOS_SISTEMA = [
  'genero',
  'rango_edad_paciente',
  'rango_edad_padres',
  'escolaridad',
  'institucion',
] as const;
export type CatalogoSistema = (typeof CATALOGOS_SISTEMA)[number];

export interface Catalogo {
  key: CatalogoSistema;
  nombre: string;
  proteccion: 'alta' | 'normal';
  permiteAgregar: boolean;
}

export interface CatalogoItem {
  id: string;
  catalogo: CatalogoSistema;
  code: string;
  label: string;
  exportLabel: string | null;
  sortOrder: number;
  active: boolean;
  soloHistorico: boolean;
  sistema: boolean;
}

export interface Estudio {
  id: string;
  code: string;
  label: string;
  grupo: string | null;
  excelCol: string;
  sortOrder: number;
  active: boolean;
}

export interface Paquete {
  id: string;
  code: string;
  label: string;
  exportLabel: string | null;
  seleccionLibre: boolean;
  sortOrder: number;
  active: boolean;
  soloHistorico: boolean;
  estudioIds: string[];
}

export interface MedioReferencia {
  id: string;
  code: string;
  label: string;
  exportLabel: string | null;
  requierePediatra: boolean;
  requiereTexto: boolean;
  sortOrder: number;
  active: boolean;
}

export interface Impacto {
  atenciones: number;
  desde: string | null;
  hasta: string | null;
}

export const GRUPO_METABOLICO = 'METABOLICO';
