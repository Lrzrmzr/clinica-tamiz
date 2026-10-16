/**
 * Claves de react-query. Las mutaciones invalidan por prefijo: cualquier
 * cambio de catálogos refresca formularios y reportes que dependen de ellos.
 */
export const qk = {
  catalogos: ['catalogos'] as const,
  settings: ['settings'] as const,
  pediatras: ['pediatras'] as const,
  atenciones: ['atenciones'] as const,
  pendientes: ['pendientes'] as const,
  reportes: ['reportes'] as const,
  bitacora: ['bitacora'] as const,
  dashboard: ['dashboard'] as const,
};

/** Prefijos que dependen de los datos de atenciones. */
export const DATOS_ATENCIONES = [qk.atenciones, qk.pendientes, qk.reportes, qk.dashboard, qk.bitacora];
