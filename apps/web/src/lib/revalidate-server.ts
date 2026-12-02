import 'server-only'
import { revalidateTag } from 'next/cache'

/**
 * Invalida tags del caché público. `{ expire: 0 }` expira la entrada YA: la
 * próxima visita es un miss bloqueante con datos frescos. (`'max'` serviría el
 * dato viejo una vez más; sin TTL eso dejaría al admin viendo su cambio sin
 * aplicar.)
 */
export function expireTags(tags: string[]): void {
  for (const tag of new Set(tags)) {
    revalidateTag(tag, { expire: 0 })
  }
}

/** Valida el cuerpo `{ tags: string[] }` de los endpoints de invalidación. */
export function parseTags(body: unknown): string[] | null {
  if (!body || typeof body !== 'object') return null
  const tags = (body as { tags?: unknown }).tags
  if (!Array.isArray(tags) || tags.length === 0 || tags.length > 100) return null
  if (tags.some((t) => typeof t !== 'string' || t.length === 0 || t.length > 256)) return null
  return tags as string[]
}
