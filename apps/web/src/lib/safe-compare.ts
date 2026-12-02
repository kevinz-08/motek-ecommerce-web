import { timingSafeEqual, createHash } from 'node:crypto'

/** Comparación de secretos en tiempo constante (hashea para igualar longitudes). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest()
  const hb = createHash('sha256').update(b).digest()
  return timingSafeEqual(ha, hb)
}
