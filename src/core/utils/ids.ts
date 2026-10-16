/** UUID v4. Ids globales desde el inicio: base para sincronizar dispositivos sin choques (§9.2). */
export function newId(): string {
  return crypto.randomUUID();
}
