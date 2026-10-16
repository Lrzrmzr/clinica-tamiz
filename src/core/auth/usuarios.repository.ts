import type { Db } from '@/core/db/adapter';
import { isPermission, type Permission } from './permissions';

export interface UsuarioRow {
  id: string;
  nombre: string;
  es_sistema: number;
  active: number;
}

export class UsuariosRepository {
  constructor(private readonly db: Db) {}

  async getSystemAdmin(): Promise<UsuarioRow> {
    const row = await this.db.get<UsuarioRow>(
      'SELECT id, nombre, es_sistema, active FROM usuarios WHERE es_sistema = 1 ORDER BY created_at LIMIT 1',
    );
    if (!row) throw new Error('No existe el administrador local; la base no tiene seed');
    return row;
  }

  async permisosDe(usuarioId: string): Promise<Permission[]> {
    const rows = await this.db.all<{ code: string }>(
      `SELECT DISTINCT rp.permiso_code AS code
         FROM usuario_roles ur JOIN rol_permisos rp ON rp.rol_id = ur.rol_id
        WHERE ur.usuario_id = ?`,
      [usuarioId],
    );
    return rows.map((r) => r.code).filter(isPermission);
  }

  async rename(db: Db, usuarioId: string, nombre: string, now: string): Promise<void> {
    await db.run('UPDATE usuarios SET nombre = ?, updated_at = ? WHERE id = ?', [nombre, now, usuarioId]);
  }

  async deviceId(): Promise<string> {
    const row = await this.db.get<{ value: string }>(
      "SELECT value FROM app_settings WHERE key = 'device.id'",
    );
    if (!row) throw new Error('No hay device.id configurado');
    return row.value;
  }
}
