/**
 * Sugerencias del buscador resueltas en memoria sobre el índice cacheado
 * (`getCachedSearchIndex`), sin query a la BD por pulsación de tecla.
 * Replica el filtro previo: cada palabra debe aparecer en nombre, descripción o
 * SKU; las palabras que son una categoría restringen por esa categoría (y sus
 * hijas). Orden por stock desc, máx. 6.
 */
import { detectCategorySlugs, extractSearchWords } from '@/lib/search'
import type { SearchIndex, SearchIndexRow } from '@/lib/cache'

export const SUGGESTION_LIMIT = 6

export function suggestFromIndex(index: SearchIndex, q: string): SearchIndexRow[] {
  const words = extractSearchWords(q)
  const matchedSlugs = detectCategorySlugs(q)
  const searchWords = words.filter((w) => !matchedSlugs.includes(w))

  // Solo restringe si alguna de las categorías detectadas existe en la BD.
  const known = new Set(index.categorySlugs)
  const activeSlugs = matchedSlugs.filter((s) => known.has(s))

  const out: SearchIndexRow[] = []
  for (const row of index.rows) {
    if (
      activeSlugs.length > 0 &&
      !(
        (row.categorySlug !== null && activeSlugs.includes(row.categorySlug)) ||
        (row.parentCategorySlug !== null && activeSlugs.includes(row.parentCategorySlug))
      )
    ) continue

    const ok = searchWords.every(
      (w) => row.hay.name.includes(w) || row.hay.description.includes(w) || row.hay.sku.includes(w),
    )
    if (!ok) continue
    out.push(row)
    if (out.length >= SUGGESTION_LIMIT) break // el índice ya viene ordenado por stock desc
  }
  return out
}
