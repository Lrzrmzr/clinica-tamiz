/** Mueve un id de `from` a `to` y devuelve el nuevo orden. */
export function moveId(ids: string[], from: number, to: number): string[] {
  const next = [...ids];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x!);
  return next;
}
