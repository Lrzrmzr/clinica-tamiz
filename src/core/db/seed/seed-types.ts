/** Forma de `catalogos-seed.json` (versión 3). */
export interface SeedCatalogItem {
  code: string;
  label: string;
  aliases: string[];
  orden?: number;
  export_label?: string;
  sistema?: boolean;
  soloHistorico?: boolean;
}

export interface SeedFile {
  _meta: { version: number };
  catalogos_sistema: Record<
    string,
    { nombre: string; proteccion: 'alta' | 'normal'; permite_agregar: boolean; items: SeedCatalogItem[] }
  >;
  catalogos_editables: {
    paquetes: {
      code: string;
      label: string;
      aliases: string[];
      estudios: string[];
      seleccion_libre?: boolean;
      revisar?: string;
    }[];
    estudios: { code: string; label: string; aliases: string[]; columna_excel: string; grupo?: string }[];
    medios_referencia: { code: string; label: string; aliases: string[]; requiere_pediatra?: boolean }[];
  };
  maestro_dinamico: {
    pediatras: { id: string; titulo: 'Dr' | 'Dra'; nombre: string; aliases: string[]; revisar?: string }[];
    pediatra_valores_especiales: { code: string; label: string; aliases: string[] }[];
  };
  identidad_seed: {
    usuarios: { code: string; nombre: string; es_sistema: boolean }[];
    roles: { code: string; nombre: string; es_sistema: boolean; permisos: '*' | string[] }[];
  };
  parametros_default: Record<string, string>;
}
