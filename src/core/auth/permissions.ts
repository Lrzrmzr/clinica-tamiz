/**
 * Catálogo de permisos (§9.4). Es la única fuente de verdad: el seed, los
 * tipos y las verificaciones derivan de aquí.
 */
export const PERMISSIONS = {
  'atenciones.ver': { modulo: 'atenciones', descripcion: 'Ver atenciones' },
  'atenciones.crear': { modulo: 'atenciones', descripcion: 'Registrar atenciones' },
  'atenciones.editar': { modulo: 'atenciones', descripcion: 'Editar atenciones' },
  'atenciones.eliminar': { modulo: 'atenciones', descripcion: 'Eliminar atenciones' },
  'atenciones.editar_cerrada': { modulo: 'atenciones', descripcion: 'Editar atenciones de semanas cerradas' },
  'pendientes.ver': { modulo: 'pendientes', descripcion: 'Ver estudios pendientes' },
  'pendientes.completar': { modulo: 'pendientes', descripcion: 'Completar o cancelar pendientes' },
  'reportes.ver': { modulo: 'reportes', descripcion: 'Ver reportes' },
  'reportes.exportar': { modulo: 'reportes', descripcion: 'Exportar reportes (PDF, Excel, CSV)' },
  'reportes.constructor': { modulo: 'reportes', descripcion: 'Usar el constructor de reportes' },
  'catalogos.ver': { modulo: 'catalogos', descripcion: 'Ver catálogos' },
  'catalogos.editar': { modulo: 'catalogos', descripcion: 'Editar catálogos de operación' },
  'catalogos.editar_protegidos': {
    modulo: 'catalogos',
    descripcion: 'Editar catálogos de sistema protegidos',
  },
  'pediatras.alta_rapida': { modulo: 'catalogos', descripcion: 'Dar de alta pediatras desde la captura' },
  'pediatras.fusionar': { modulo: 'catalogos', descripcion: 'Fusionar pediatras duplicados' },
  'importacion.ejecutar': { modulo: 'datos', descripcion: 'Importar Excel' },
  'respaldos.crear': { modulo: 'datos', descripcion: 'Crear respaldos' },
  'respaldos.restaurar': { modulo: 'datos', descripcion: 'Restaurar respaldos' },
  'datos.purgar': { modulo: 'datos', descripcion: 'Purgar registros eliminados' },
  'parametros.editar': { modulo: 'administracion', descripcion: 'Editar parámetros' },
  'bitacora.ver': { modulo: 'administracion', descripcion: 'Ver la bitácora' },
  'usuarios.administrar': { modulo: 'administracion', descripcion: 'Administrar usuarios (futuro)' },
} as const satisfies Record<string, { modulo: string; descripcion: string }>;

export type Permission = keyof typeof PERMISSIONS;

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export function isPermission(value: string): value is Permission {
  return Object.hasOwn(PERMISSIONS, value);
}
