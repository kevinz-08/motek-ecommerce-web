/**
 * Tags de invalidación del caché público (sin TTL). Cada dominio tiene un tag
 * global y las entidades con página propia tienen además un tag por entidad.
 * Mapa completo tag → datos → quién lo invalida: README, sección «Consumo de Neon».
 */
export const CACHE_TAGS = {
  products: 'products',
  categories: 'categories',
  home: 'home',
  catalog: 'catalog',
  orders: 'orders',
  hero: 'hero',
  motorcycles: 'motorcycles',
  settings: 'settings',
  /** Ciudades de Vendelo (selector del checkout). */
  cities: 'cities',
  /** Índice en memoria del buscador (sugerencias). */
  search: 'search',
} as const

export type CacheTag = (typeof CACHE_TAGS)[keyof typeof CACHE_TAGS]

/** Tag de una sola ficha de producto: `product:<slug>`. */
export function productTag(slug: string): string {
  return `product:${slug}`
}

/** Tags globales (sin los por entidad) que invalida el botón «Refrescar tienda». */
export const ALL_GLOBAL_TAGS: string[] = Object.values(CACHE_TAGS)
