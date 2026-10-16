import type { Db, SqlValue } from '@/core/db/adapter';
import type { EstadoEstudio } from '@/features/atenciones/atencion.schema';

/** Valor de una dimensión ya resuelto (etiqueta vigente + texto de exportación). */
export interface DimValue {
  id: string;
  code: string;
  label: string;
  exportLabel: string;
  order: number;
}

export interface FactEstudio {
  estudioId: string;
  code: string;
  label: string;
  grupo: string | null;
  excelCol: string;
  order: number;
  estado: EstadoEstudio;
  fechaRealizado: string | null;
}

/** Una atención desnormalizada: unidad de análisis de todos los reportes. */
export interface Fact {
  id: string;
  folio: number;
  fecha: string;
  numero: number;
  genero: DimValue;
  rangoEdad: DimValue;
  madreEdad: DimValue;
  madreEscolaridad: DimValue;
  padreEdad: DimValue;
  padreEscolaridad: DimValue;
  institucion: DimValue;
  paquete: DimValue & { seleccionLibre: boolean };
  medio: DimValue;
  medioOtro: string | null;
  pediatra: DimValue | null;
  zona: string | null;
  contacto: string | null;
  estudios: FactEstudio[];
}

export interface FactFilter {
  paqueteIds?: string[];
  medioIds?: string[];
  pediatraIds?: string[];
  institucionIds?: string[];
  generoIds?: string[];
}

const ITEM_JOINS = [
  ['genero', 'genero_id'],
  ['rango', 'rango_edad_id'],
  ['me', 'madre_rango_edad_id'],
  ['mes', 'madre_escolaridad_id'],
  ['pe', 'padre_rango_edad_id'],
  ['pes', 'padre_escolaridad_id'],
  ['inst', 'institucion_id'],
] as const;

const itemCols = ITEM_JOINS.map(
  ([a]) =>
    `${a}.id AS ${a}_id, ${a}.code AS ${a}_code, ${a}.label AS ${a}_label, ` +
    `COALESCE(${a}.export_label, ${a}.label) AS ${a}_export, ${a}.sort_order AS ${a}_order`,
).join(',\n');

type R = Record<string, SqlValue>;

const dim = (r: R, a: string): DimValue => ({
  id: String(r[`${a}_id`]),
  code: String(r[`${a}_code`]),
  label: String(r[`${a}_label`]),
  exportLabel: String(r[`${a}_export`]),
  order: Number(r[`${a}_order`]),
});

/**
 * Carga las atenciones (no eliminadas) del rango con todas sus dimensiones.
 * El NUMERO se calcula sobre el mes completo (§2.8).
 */
export async function loadFacts(
  db: Db,
  desde: string,
  hasta: string,
  filter: FactFilter = {},
): Promise<Fact[]> {
  const where: string[] = ['n.fecha BETWEEN ? AND ?'];
  const params: SqlValue[] = [`${desde.slice(0, 7)}-01`, hasta, desde, hasta];
  const inList = (col: string, ids?: string[]) => {
    if (!ids?.length) return;
    where.push(`${col} IN (${ids.map(() => '?').join(',')})`);
    params.push(...ids);
  };
  inList('n.paquete_id', filter.paqueteIds);
  inList('n.medio_referencia_id', filter.medioIds);
  inList('n.pediatra_id', filter.pediatraIds);
  inList('n.institucion_id', filter.institucionIds);
  inList('n.genero_id', filter.generoIds);

  const rows = await db.all<R>(
    `WITH n AS (
       SELECT a.*, ROW_NUMBER() OVER (PARTITION BY substr(a.fecha, 1, 7) ORDER BY a.fecha, a.folio) AS numero
         FROM atenciones a
        WHERE a.deleted_at IS NULL AND a.fecha BETWEEN ? AND ?
     )
     SELECT n.id, n.folio, n.fecha, n.numero, n.medio_referencia_otro, n.zona, n.contacto,
            ${itemCols},
            p.id AS paq_id, p.code AS paq_code, p.label AS paq_label, p.export_label AS paq_export,
            p.sort_order AS paq_order, p.seleccion_libre AS paq_libre,
            m.id AS med_id, m.code AS med_code, m.label AS med_label,
            COALESCE(m.export_label, upper(m.label)) AS med_export, m.sort_order AS med_order,
            ped.id AS ped_id, ped.titulo AS ped_titulo, ped.nombre AS ped_nombre, ped.especial AS ped_especial
       FROM n
       ${ITEM_JOINS.map(([a, col]) => `JOIN catalogo_items ${a} ON ${a}.id = n.${col}`).join('\n')}
       JOIN paquetes p ON p.id = n.paquete_id
       JOIN medios_referencia m ON m.id = n.medio_referencia_id
       LEFT JOIN pediatras ped ON ped.id = n.pediatra_id
      WHERE ${where.join(' AND ')}
      ORDER BY n.fecha, n.folio`,
    params,
  );

  const ids = rows.map((r) => String(r.id));
  const estudios = new Map<string, FactEstudio[]>();
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const es = await db.all<R>(
      `SELECT ae.atencion_id, e.id, e.code, e.label, e.grupo, e.excel_col, e.sort_order, ae.estado, ae.fecha_realizado
         FROM atencion_estudios ae JOIN estudios e ON e.id = ae.estudio_id
        WHERE ae.atencion_id IN (${chunk.map(() => '?').join(',')})
        ORDER BY e.sort_order`,
      chunk,
    );
    for (const e of es) {
      const list = estudios.get(String(e.atencion_id)) ?? [];
      list.push({
        estudioId: String(e.id),
        code: String(e.code),
        label: String(e.label),
        grupo: e.grupo as string | null,
        excelCol: String(e.excel_col),
        order: Number(e.sort_order),
        estado: e.estado as EstadoEstudio,
        fechaRealizado: e.fecha_realizado as string | null,
      });
      estudios.set(String(e.atencion_id), list);
    }
  }

  return rows.map((r) => {
    const pedLabel = r.ped_id
      ? r.ped_titulo
        ? `${String(r.ped_titulo)}. ${String(r.ped_nombre)}`
        : String(r.ped_nombre)
      : null;
    return {
      id: String(r.id),
      folio: Number(r.folio),
      fecha: String(r.fecha),
      numero: Number(r.numero),
      genero: dim(r, 'genero'),
      rangoEdad: dim(r, 'rango'),
      madreEdad: dim(r, 'me'),
      madreEscolaridad: dim(r, 'mes'),
      padreEdad: dim(r, 'pe'),
      padreEscolaridad: dim(r, 'pes'),
      institucion: dim(r, 'inst'),
      paquete: {
        id: String(r.paq_id),
        code: String(r.paq_code),
        label: String(r.paq_label),
        exportLabel: String(r.paq_export ?? r.paq_label),
        order: Number(r.paq_order),
        seleccionLibre: r.paq_libre === 1,
      },
      medio: {
        id: String(r.med_id),
        code: String(r.med_code),
        label: String(r.med_label),
        exportLabel: String(r.med_export),
        order: Number(r.med_order),
      },
      medioOtro: r.medio_referencia_otro as string | null,
      pediatra: r.ped_id
        ? {
            id: String(r.ped_id),
            code: r.ped_especial ? String(r.ped_especial) : 'PED',
            label: pedLabel!,
            exportLabel: pedLabel!.replace('.', '').toUpperCase(),
            order: r.ped_especial ? 1 : 0,
          }
        : null,
      zona: r.zona as string | null,
      contacto: r.contacto as string | null,
      estudios: estudios.get(String(r.id)) ?? [],
    };
  });
}

/** Estudios completados (pendientes que se realizaron) dentro del rango, sin importar la fecha de la atención. */
export async function loadCompletados(
  db: Db,
  desde: string,
  hasta: string,
): Promise<{ code: string; label: string; order: number; n: number }[]> {
  return db.all(
    `SELECT e.code, e.label, e.sort_order AS "order", COUNT(*) AS n
       FROM atencion_estudios ae
       JOIN estudios e ON e.id = ae.estudio_id
       JOIN atenciones a ON a.id = ae.atencion_id
      WHERE a.deleted_at IS NULL AND ae.fecha_realizado BETWEEN ? AND ?
      GROUP BY e.id ORDER BY e.sort_order`,
    [desde, hasta],
  );
}
