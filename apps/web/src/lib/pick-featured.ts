/** Elección y barajado de los destacados de la home (sin dependencias de UI). */

/** PRNG determinístico (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Elige `count` productos del pool. Con semilla 0 no baraja (orden del servidor). */
export function pickFeatured<T>(pool: T[], count: number, seed: number): T[] {
  if (seed === 0) return pool.slice(0, count)
  const rand = mulberry32(seed)
  const copy = pool.slice()
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j]!, copy[i]!]
  }
  return copy.slice(0, count)
}

