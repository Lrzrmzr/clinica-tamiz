/** Distancia de edición (Levenshtein) con memoria O(min(a,b)). */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length < b.length) [a, b] = [b, a];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length]!;
}

/** 1 = idénticas, 0 = sin parecido. */
export function ratio(a: string, b: string): number {
  const max = Math.max(a.length, b.length);
  return max === 0 ? 1 : 1 - levenshtein(a, b) / max;
}

const tokensMatch = (a: string, b: string) => a === b || (a.length > 3 && b.length > 3 && ratio(a, b) >= 0.8);

/**
 * Similitud entre nombres ya normalizados (sin título). Pensada para detectar
 * duplicados de captura: "SERGIO MEDRANO" ≈ "SERGIO OCTAVIO MEDRANO",
 * "MIREIA CARDENAS" ≈ "MIREYA CARDENAS", "MEDRANO" ≈ "SERGIO OCTAVIO MEDRANO".
 */
export function nameSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const ta = a.split(' ');
  const tb = b.split(' ');
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const matched = short.filter((t) => long.some((u) => tokensMatch(t, u))).length;

  // Todas las palabras del nombre corto están en el largo: mismo nombre con más o menos apellidos.
  const contained = matched === short.length ? 0.85 + 0.1 * (short.length / long.length) : 0;
  const tokenScore = (2 * matched) / (ta.length + tb.length);
  return Math.max(contained, tokenScore, ratio(a, b));
}
