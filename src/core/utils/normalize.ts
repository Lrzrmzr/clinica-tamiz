/**
 * Normaliza texto capturado a mano para compararlo contra alias:
 * mayúsculas, sin acentos, sin puntos ni comas, "+" con espacios uniformes y
 * sin espacios dobles. `'  Paquete 4 +ma '` → `'PAQUETE 4 + MA'`.
 */
export function normalizeText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[.,;]/g, ' ')
    .replace(/\s*\+\s*/g, ' + ')
    .replace(/\s+/g, ' ')
    .trim();
}

const TITLE_PREFIX = /^(DRA|DR)\b\s*/;

/** Separa el título (Dr/Dra) del nombre de un pediatra escrito a mano. */
export function splitDoctorName(raw: unknown): { titulo: 'Dr' | 'Dra' | null; nombreNorm: string } {
  const norm = normalizeText(raw);
  const m = TITLE_PREFIX.exec(norm);
  if (!m) return { titulo: null, nombreNorm: norm };
  return { titulo: m[1] === 'DRA' ? 'Dra' : 'Dr', nombreNorm: norm.slice(m[0].length).trim() };
}

/** Nombre normalizado para búsqueda (sin título). */
export function normalizePersonName(raw: unknown): string {
  return splitDoctorName(raw).nombreNorm;
}
