import type { Actor } from '@/core/auth/actor';
import type { DatabaseAdapter } from '@/core/db/adapter';

/**
 * Contexto que reciben todos los servicios: la base y el actor. Ningún
 * servicio escribe sin actor (§13, regla de revisión).
 */
export interface ServiceContext {
  db: DatabaseAdapter;
  actor: Actor;
}
