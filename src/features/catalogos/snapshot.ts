import type { Db } from '@/core/db/adapter';
import { listItems } from './catalogos-sistema.service';
import type { CatalogoItem, CatalogoSistema, Estudio, MedioReferencia, Paquete } from './catalogos.types';
import { listEstudios, listMedios, listPaquetes } from './operacion.service';

/** Todos los catálogos en memoria: los usan el formulario, las validaciones y las exportaciones. */
export interface CatalogSnapshot {
  items: CatalogoItem[];
  itemsById: Map<string, CatalogoItem>;
  porCatalogo: Record<CatalogoSistema, CatalogoItem[]>;
  estudios: Estudio[];
  estudiosById: Map<string, Estudio>;
  paquetes: Paquete[];
  paquetesById: Map<string, Paquete>;
  medios: MedioReferencia[];
  mediosById: Map<string, MedioReferencia>;
}

export async function loadCatalogSnapshot(db: Db): Promise<CatalogSnapshot> {
  const [items, estudios, paquetes, medios] = await Promise.all([
    listItems(db),
    listEstudios(db),
    listPaquetes(db),
    listMedios(db),
  ]);
  const porCatalogo = {
    genero: [],
    rango_edad_paciente: [],
    rango_edad_padres: [],
    escolaridad: [],
    institucion: [],
  } as Record<CatalogoSistema, CatalogoItem[]>;
  for (const i of items) porCatalogo[i.catalogo].push(i);
  return {
    items,
    itemsById: new Map(items.map((i) => [i.id, i])),
    porCatalogo,
    estudios,
    estudiosById: new Map(estudios.map((e) => [e.id, e])),
    paquetes,
    paquetesById: new Map(paquetes.map((p) => [p.id, p])),
    medios,
    mediosById: new Map(medios.map((m) => [m.id, m])),
  };
}

/** Id de un ítem de catálogo de sistema por código (p. ej. el 'ND' de escolaridad). */
export function itemByCode(
  s: CatalogSnapshot,
  catalogo: CatalogoSistema,
  code: string,
): CatalogoItem | undefined {
  return s.porCatalogo[catalogo].find((i) => i.code === code);
}
