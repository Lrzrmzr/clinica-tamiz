import type { Db, SqlValue } from '@/core/db/adapter';
import type { EstadoEstudio } from './atencion.schema';

export interface AtencionEstudio {
  estudioId: string;
  code: string;
  label: string;
  grupo: string | null;
  estado: EstadoEstudio;
  fechaRealizado: string | null;
}

export interface AtencionDetalle {
  id: string;
  folio: number;
  fecha: string;
  generoId: string;
  rangoEdadId: string;
  madreRangoEdadId: string;
  madreEscolaridadId: string;
  padreRangoEdadId: string;
  padreEscolaridadId: string;
  institucionId: string;
  paqueteId: string;
  medioReferenciaId: string;
  pediatraId: string | null;
  medioReferenciaOtro: string | null;
  zona: string | null;
  contacto: string | null;
  notas: string | null;
  origen: 'captura' | 'importacion';
  origenRef: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  estudios: AtencionEstudio[];
}

export interface AtencionResumen {
  id: string;
  folio: number;
  fecha: string;
  numero: number;
  paquete: string;
  medio: string;
  pediatra: string | null;
  estudios: Pick<AtencionEstudio, 'code' | 'estado'>[];
}

interface DetalleRow {
  id: string;
  folio: number;
  fecha: string;
  genero_id: string;
  rango_edad_id: string;
  madre_rango_edad_id: string;
  madre_escolaridad_id: string;
  padre_rango_edad_id: string;
  padre_escolaridad_id: string;
  institucion_id: string;
  paquete_id: string;
  medio_referencia_id: string;
  pediatra_id: string | null;
  medio_referencia_otro: string | null;
  zona: string | null;
  contacto: string | null;
  notas: string | null;
  origen: 'captura' | 'importacion';
  origen_ref: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Columnas de BD ↔ campos del dominio (los mismos nombres que el esquema de captura). */
export const COLUMN_MAP = {
  folio: 'folio',
  fecha: 'fecha',
  generoId: 'genero_id',
  rangoEdadId: 'rango_edad_id',
  madreRangoEdadId: 'madre_rango_edad_id',
  madreEscolaridadId: 'madre_escolaridad_id',
  padreRangoEdadId: 'padre_rango_edad_id',
  padreEscolaridadId: 'padre_escolaridad_id',
  institucionId: 'institucion_id',
  paqueteId: 'paquete_id',
  medioReferenciaId: 'medio_referencia_id',
  pediatraId: 'pediatra_id',
  medioReferenciaOtro: 'medio_referencia_otro',
  zona: 'zona',
  contacto: 'contacto',
  notas: 'notas',
} as const;

export type AtencionFields = { [K in keyof typeof COLUMN_MAP]: SqlValue };

export async function getEstudiosDe(db: Db, atencionIds: string[]): Promise<Map<string, AtencionEstudio[]>> {
  const map = new Map<string, AtencionEstudio[]>();
  if (!atencionIds.length) return map;
  // Por lotes para no exceder el límite de parámetros de SQLite.
  for (let i = 0; i < atencionIds.length; i += 500) {
    const chunk = atencionIds.slice(i, i + 500);
    const rows = await db.all<{
      atencion_id: string;
      estudio_id: string;
      code: string;
      label: string;
      grupo: string | null;
      estado: EstadoEstudio;
      fecha_realizado: string | null;
    }>(
      `SELECT ae.atencion_id, ae.estudio_id, e.code, e.label, e.grupo, ae.estado, ae.fecha_realizado
         FROM atencion_estudios ae JOIN estudios e ON e.id = ae.estudio_id
        WHERE ae.atencion_id IN (${chunk.map(() => '?').join(',')})
        ORDER BY e.sort_order`,
      chunk,
    );
    for (const r of rows) {
      const list = map.get(r.atencion_id) ?? [];
      list.push({
        estudioId: r.estudio_id,
        code: r.code,
        label: r.label,
        grupo: r.grupo,
        estado: r.estado,
        fechaRealizado: r.fecha_realizado,
      });
      map.set(r.atencion_id, list);
    }
  }
  return map;
}

export async function findAtencion(db: Db, id: string): Promise<AtencionDetalle | undefined> {
  const r = await db.get<DetalleRow>('SELECT * FROM atenciones WHERE id = ?', [id]);
  if (!r) return undefined;
  const estudios = (await getEstudiosDe(db, [id])).get(id) ?? [];
  return {
    id: r.id,
    folio: r.folio,
    fecha: r.fecha,
    generoId: r.genero_id,
    rangoEdadId: r.rango_edad_id,
    madreRangoEdadId: r.madre_rango_edad_id,
    madreEscolaridadId: r.madre_escolaridad_id,
    padreRangoEdadId: r.padre_rango_edad_id,
    padreEscolaridadId: r.padre_escolaridad_id,
    institucionId: r.institucion_id,
    paqueteId: r.paquete_id,
    medioReferenciaId: r.medio_referencia_id,
    pediatraId: r.pediatra_id,
    medioReferenciaOtro: r.medio_referencia_otro,
    zona: r.zona,
    contacto: r.contacto,
    notas: r.notas,
    origen: r.origen,
    origenRef: r.origen_ref,
    deletedAt: r.deleted_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    estudios,
  };
}

export interface ListFiltro {
  desde: string;
  hasta: string;
  folio?: number;
  incluirEliminadas?: boolean;
}

/**
 * Lista del periodo con el NUMERO derivado (consecutivo por mes, §2.8). El
 * número se calcula sobre todo el mes aunque el filtro sea una semana.
 */
export async function listAtenciones(db: Db, f: ListFiltro): Promise<AtencionResumen[]> {
  const params: SqlValue[] = [`${f.desde.slice(0, 7)}-01`, f.hasta, f.desde, f.hasta];
  let extra = '';
  if (f.folio) {
    extra = ' AND n.folio = ?';
    params.push(f.folio);
  }
  const rows = await db.all<{
    id: string;
    folio: number;
    fecha: string;
    numero: number;
    paquete: string;
    medio: string;
    pediatra: string | null;
  }>(
    `WITH numeradas AS (
       SELECT a.id, a.folio, a.fecha, a.paquete_id, a.medio_referencia_id, a.pediatra_id,
              ROW_NUMBER() OVER (PARTITION BY substr(a.fecha, 1, 7) ORDER BY a.fecha, a.folio) AS numero
         FROM atenciones a
        WHERE a.deleted_at IS NULL AND a.fecha BETWEEN ? AND ?
     )
     SELECT n.id, n.folio, n.fecha, n.numero, p.label AS paquete, m.label AS medio,
            CASE WHEN pe.titulo IS NULL THEN pe.nombre ELSE pe.titulo || '. ' || pe.nombre END AS pediatra
       FROM numeradas n
       JOIN paquetes p ON p.id = n.paquete_id
       JOIN medios_referencia m ON m.id = n.medio_referencia_id
       LEFT JOIN pediatras pe ON pe.id = n.pediatra_id
      WHERE n.fecha BETWEEN ? AND ?${extra}
      ORDER BY n.fecha DESC, n.folio DESC`,
    params,
  );
  const estudios = await getEstudiosDe(
    db,
    rows.map((r) => r.id),
  );
  return rows.map((r) => ({
    ...r,
    estudios: (estudios.get(r.id) ?? []).map((e) => ({ code: e.code, estado: e.estado })),
  }));
}

export async function findByFolio(
  db: Db,
  folio: number,
): Promise<{ id: string; deleted_at: string | null } | undefined> {
  return db.get('SELECT id, deleted_at FROM atenciones WHERE folio = ?', [folio]);
}

export async function maxFolio(db: Db): Promise<number> {
  return (await db.get<{ m: number | null }>('SELECT MAX(folio) AS m FROM atenciones'))?.m ?? 0;
}

export async function zonasPrevias(db: Db): Promise<string[]> {
  const rows = await db.all<{ zona: string }>(
    `SELECT zona FROM atenciones WHERE zona IS NOT NULL AND zona <> '' AND deleted_at IS NULL
      GROUP BY zona ORDER BY COUNT(*) DESC, zona LIMIT 50`,
  );
  return rows.map((r) => r.zona);
}
