/**
 * Capa de caché para las páginas públicas de la tienda — SIN TTL.
 *
 * Principio: la navegación pública NO toca la base de datos (Neon cobra por
 * tiempo de compute encendido, y un crawler recorriendo la tienda lo mantiene
 * despierto). Cada lectura pública pasa por `cached()`, que nunca caduca por
 * tiempo: se refresca únicamente cuando alguien invalida su tag
 * (`/api/admin/revalidate` desde el panel, `/api/internal/revalidate` desde la
 * API tras pagos/devoluciones, o el botón «Refrescar tienda»).
 *
 * Consecuencia: toda mutación debe invalidar el tag de lo que cambia. Una
 * mutación sin invalidación deja datos viejos hasta el próximo refresco manual.
 * Mapa tag → datos → quién invalida: README, sección «Consumo de Neon».
 *
 * Tags:
 *   products        listados y fichas de producto
 *   product:<slug>  una sola ficha (la invalida la API tras cada venta)
 *   categories      árbol y datos de categorías
 *   home            datos específicos de la home
 *   catalog         listados del catálogo (grid con y sin filtros)
 *   hero            banners del carrusel hero
 *   motorcycles     marcas/modelos compatibles
 *   settings        ajustes públicos (anticipo contraentrega)
 *   cities          ciudades de Vendelo
 *   search          índice del buscador
 */
import { unstable_cache } from 'next/cache'
import { cache } from 'react'
import { prisma } from '@/infrastructure/database/prisma-client'
import { PrismaProductRepository } from '@/infrastructure/repositories/PrismaProductRepository'
import { ListProducts, type Product } from '@motek/domain'
import { CACHE_TAGS, productTag } from './cache-tags'

export { CACHE_TAGS, productTag }

/**
 * Envuelve una lectura en `unstable_cache` sin TTL (`revalidate: false`) más
 * `React.cache` (deduplica dentro de un mismo render). Los argumentos de `fn`
 * forman parte de la clave. El valor devuelto se serializa a JSON: las fechas
 * llegan como string.
 */
export function cached<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
  key: string,
  tags: string[],
): (...args: A) => Promise<R> {
  return cache(unstable_cache(fn, [key], { revalidate: false, tags }))
}

// ── Navegación (navbar, todas las páginas del storefront) ──────────────────────

export type NavCategory = {
  id: string
  name: string
  slug: string
  children: { id: string; name: string; slug: string }[]
}

/** Árbol completo de categorías para el Navbar (layout global del storefront). */
export const getCachedNavCategories = cached(
  async (): Promise<NavCategory[]> => {
    const parents = await prisma.category.findMany({
      where: { parentId: null },
      include: { children: { select: { id: true, name: true, slug: true }, orderBy: { name: 'asc' } } },
      orderBy: { name: 'asc' },
    })
    return parents.map((p) => ({ id: p.id, name: p.name, slug: p.slug, children: p.children }))
  },
  'nav-categories',
  [CACHE_TAGS.categories],
)

// ── Buscar por moto (navbar) ────────────────────────────────────────────────

export type MotorcycleBrandGroup = {
  brand: string
  models: string[]
}

/** Marcas y modelos con al menos un producto compatible, para «Buscar por moto». */
export const getCachedMotorcycleBrands = cached(
  async (): Promise<MotorcycleBrandGroup[]> => {
    const rows = await prisma.motorcycleCompatibility.findMany({
      select: { brand: true, model: true },
      distinct: ['brand', 'model'],
      orderBy: [{ brand: 'asc' }, { model: 'asc' }],
    })
    const byBrand = new Map<string, string[]>()
    for (const row of rows) {
      const models = byBrand.get(row.brand) ?? []
      models.push(row.model)
      byBrand.set(row.brand, models)
    }
    return Array.from(byBrand.entries())
      .map(([brand, models]) => ({ brand, models }))
      .sort((a, b) => a.brand.localeCompare(b.brand))
  },
  'motorcycle-brands',
  [CACHE_TAGS.motorcycles],
)

// ── Home ──────────────────────────────────────────────────────────────────────

/** Cuántas categorías padre se muestran en el grid de categorías de la home. */
const HOME_CATEGORIES_COUNT = 5

/** Categorías raíz para el grid «¿Qué estás buscando?» de la home. */
export const getCachedHomeCategories = cached(
  async () => {
    return prisma.category.findMany({
      where: { parentId: null },
      orderBy: { name: 'asc' },
      take: HOME_CATEGORIES_COUNT,
    })
  },
  'home-categories',
  [CACHE_TAGS.categories],
)

/** Cuántos destacados muestra la home. */
export const FEATURED_PRODUCTS_COUNT = 6
/** Tamaño del pool cacheado del que el navegador elige y baraja los destacados. */
const FEATURED_POOL_SIZE = 12

/**
 * Pool de destacados: los más recientes con stock, un producto por categoría
 * distinta primero. Es DETERMINÍSTICO (sin ORDER BY RANDOM()): el servidor
 * cachea el pool y el navegador lo baraja (ver FeaturedProducts). Se invalida
 * con `products`/`home`; la API lo invalida cuando una venta deja un producto
 * agotado o en su última unidad.
 */
export const getCachedFeaturedProducts = cached(
  async (): Promise<Product[]> => {
    const repo = new PrismaProductRepository()
    const recent = await prisma.product.findMany({
      where: { stock: { gt: 0 }, isActive: true, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 60,
      select: { id: true, categoryId: true },
    })
    if (recent.length === 0) return []

    const seenCategories = new Set<string>()
    const diverse: typeof recent = []
    for (const row of recent) {
      if (diverse.length >= FEATURED_POOL_SIZE) break
      if (seenCategories.has(row.categoryId)) continue
      seenCategories.add(row.categoryId)
      diverse.push(row)
    }
    if (diverse.length < FEATURED_POOL_SIZE) {
      const used = new Set(diverse.map((r) => r.id))
      for (const row of recent) {
        if (diverse.length >= FEATURED_POOL_SIZE) break
        if (used.has(row.id)) continue
        diverse.push(row)
        used.add(row.id)
      }
    }

    const products = await Promise.all(diverse.map((r) => repo.findById(r.id)))
    return products.filter((p): p is Product => p !== null)
  },
  'home-featured-pool',
  [CACHE_TAGS.products, CACHE_TAGS.home],
)

/** Banners activos del carrusel hero, en el orden definido desde /admin/banners. */
export const getCachedHeroBanners = cached(
  async () => {
    return prisma.heroBanner.findMany({
      where: { isActive: true },
      orderBy: { order: 'asc' },
    })
  },
  'home-hero-banners',
  [CACHE_TAGS.hero],
)

/** Cuántos productos se muestran en cada showcase de categoría de la home. */
const CATEGORY_SHOWCASE_PRODUCTS_COUNT = 6

export type CategoryShowcaseData = {
  category: { id: string; name: string; slug: string } | null
  products: Product[]
}

/**
 * Showcase de una categoría padre para la home (los productos más recientes,
 * incluyendo subcategorías). `slug` y `limit` forman parte de la clave.
 */
export const getCachedCategoryShowcase = cached(
  async (slug: string, limit: number = CATEGORY_SHOWCASE_PRODUCTS_COUNT): Promise<CategoryShowcaseData> => {
    const category = await prisma.category.findUnique({ where: { slug } })
    if (!category) return { category: null, products: [] }

    const children = await prisma.category.findMany({
      where: { parentId: category.id },
      select: { id: true },
    })
    const categoryIds = [category.id, ...children.map((c) => c.id)]

    const rows = await prisma.product.findMany({
      where: { isActive: true, stock: { gt: 0 }, categoryId: { in: categoryIds } },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: { id: true },
    })

    const repo = new PrismaProductRepository()
    const products = await Promise.all(rows.map((r) => repo.findById(r.id).then((p) => p!)))

    return {
      category: { id: category.id, name: category.name, slug: category.slug },
      products,
    }
  },
  'home-category-showcase',
  [CACHE_TAGS.products, CACHE_TAGS.home, CACHE_TAGS.categories],
)

// ── Catalog grid (parameterized) ──────────────────────────────────────────────

export type CatalogGridParams = {
  categorySlug?: string
  search?: string
  page: number
  inStock?: boolean
  minPrice?: number
  maxPrice?: number
  motorcycleBrand?: string
  motorcycleModel?: string
}

type ParentCategorySlim = {
  id: string; name: string; slug: string
  children: Array<{ id: string; name: string; slug: string }>
}

/** Grid del catálogo. Cada combinación de filtros tiene su propia entrada. */
export const getCachedCatalogGrid = cached(
  async (params: CatalogGridParams) => {
    const repo = new PrismaProductRepository()
    const [result, parentCategories] = await Promise.all([
      new ListProducts(repo).execute({ ...params, limit: 12 }),
      prisma.category.findMany({
        where: { parentId: null },
        include: { children: { select: { id: true, name: true, slug: true } } },
        orderBy: { name: 'asc' },
      }) as Promise<ParentCategorySlim[]>,
    ])
    return { result, parentCategories }
  },
  'catalog-grid',
  [CACHE_TAGS.products, CACHE_TAGS.catalog, CACHE_TAGS.categories, CACHE_TAGS.motorcycles],
)

/**
 * Datos mínimos de una categoría para la metadata de /catalogo
 * (`generateMetadata` corre en cada hit de crawler: no puede ir a la BD).
 */
export const getCachedCategoryMeta = cached(
  async (slug: string) => {
    const cat = await prisma.category.findUnique({
      where: { slug },
      select: { slug: true, name: true, description: true },
    })
    return cat
  },
  'category-meta',
  [CACHE_TAGS.categories],
)

// ── Product detail ────────────────────────────────────────────────────────────

export type ProductDetail = {
  product: Product
  /** Descripción a mostrar: estructurada > columna `description` > la del producto. */
  description: string
  benefits: { id: string; descriptionId: string; title: string | null; body: string; order: number }[]
  category: { name: string; slug: string } | null
}

/** Marca interna para no cachear slugs inexistentes (los crawlers inventan URLs). */
class ProductNotFound extends Error {}

async function loadProductDetail(slug: string): Promise<ProductDetail> {
  const repo = new PrismaProductRepository()
  const product = await repo.findBySlug(slug)
  if (!product || !product.isActive) throw new ProductNotFound(slug)

  const [row, structured, category] = await Promise.all([
    prisma.product.findUnique({ where: { id: product.id }, select: { description: true } }),
    prisma.productDescription.findUnique({
      where: { productId: product.id },
      include: { benefits: { orderBy: { order: 'asc' } } },
    }),
    prisma.category.findUnique({ where: { id: product.categoryId }, select: { name: true, slug: true } }),
  ])

  return {
    product,
    description: structured?.generalDescription || row?.description || product.description,
    benefits: structured?.benefits ?? [],
    category,
  }
}

/** Una entrada de caché por slug: el slug va en la clave y en el tag `product:<slug>`. */
const cachedProductDetail = cache((slug: string) =>
  unstable_cache(() => loadProductDetail(slug), ['product-detail', slug], {
    revalidate: false,
    tags: [CACHE_TAGS.products, CACHE_TAGS.categories, productTag(slug)],
  })(),
)

/**
 * Todo lo que necesita la ficha en UNA entrada de caché: producto, descripción
 * estructurada, beneficios y categoría. Lleva `product:<slug>` (la invalida la
 * API tras cada venta) y `products` (la invalida el admin al editar).
 * Devuelve `null` si el producto no existe — y eso NO se cachea (la excepción
 * interna evita guardar un 404 por cada URL que invente un crawler).
 */
export async function getCachedProductDetail(slug: string): Promise<ProductDetail | null> {
  try {
    return await cachedProductDetail(slug)
  } catch (e) {
    if (e instanceof ProductNotFound) return null
    throw e
  }
}

// ── Related products ──────────────────────────────────────────────────────────

/** Hasta 4 productos de la misma categoría, excluyendo el producto actual. */
export const getCachedRelatedProducts = cached(
  async (categoryId: string, excludeSlug: string) => {
    const repo = new PrismaProductRepository()
    return repo.findRelatedByCategory(categoryId, excludeSlug)
  },
  'related-products',
  [CACHE_TAGS.products],
)

// ── Sitemap ───────────────────────────────────────────────────────────────────

/** Slugs y fecha de modificación de los productos visibles, para sitemap.xml. */
export const getCachedSitemapProducts = cached(
  async () => {
    return prisma.product.findMany({
      where: { isActive: true, stock: { gt: 0 }, deletedAt: null },
      select: { slug: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
    })
  },
  'sitemap-products',
  [CACHE_TAGS.products],
)

// ── Ajustes públicos (políticas) ──────────────────────────────────────────────

/** Anticipo pre-envío de contraentrega en centavos COP (`Settings.COD_DEPOSIT_AMOUNT`). */
export const getCachedCodDepositCents = cached(
  async (): Promise<number> => {
    const row = await prisma.settings.findUnique({ where: { key: 'COD_DEPOSIT_AMOUNT' } })
    return Math.max(0, parseInt(row?.value ?? '0', 10) || 0)
  },
  'cod-deposit-cents',
  [CACHE_TAGS.settings],
)

// ── Ciudades de Vendelo (checkout) ────────────────────────────────────────────

export type CityRow = {
  code: string
  name: string
  subdivisionCode: string | null
  serviceStatus: string | null
  serviceUnavailableMessage: string | null
}

/** Catálogo completo de ciudades de Vendelo; el filtrado por texto ocurre en memoria. */
export const getCachedCities = cached(
  async (): Promise<CityRow[]> => {
    return prisma.vendeloCity.findMany({
      select: {
        code: true,
        name: true,
        subdivisionCode: true,
        serviceStatus: true,
        serviceUnavailableMessage: true,
      },
      orderBy: { name: 'asc' },
    }) as Promise<CityRow[]>
  },
  'vendelo-cities',
  [CACHE_TAGS.cities],
)

// ── Índice del buscador ───────────────────────────────────────────────────────

export type SearchIndexRow = {
  id: string
  name: string
  slug: string
  price: number
  image: string | undefined
  stock: number
  /** nombre + sku + descripción (recortada) en minúsculas, para `includes`. */
  hay: { name: string; sku: string; description: string }
  categoryName: string | null
  categorySlug: string | null
  parentCategorySlug: string | null
}

export type SearchIndex = { rows: SearchIndexRow[]; categorySlugs: string[] }

const SEARCH_DESCRIPTION_CHARS = 500

/**
 * Índice en memoria de los productos activos para las sugerencias del buscador.
 * Evita una query por pulsación de tecla. La descripción se recorta a
 * 500 caracteres para mantener la entrada por debajo del límite de 2 MB de la
 * caché de datos de Next.
 */
export const getCachedSearchIndex = cached(
  async (): Promise<SearchIndex> => {
    const [products, categories] = await Promise.all([
      prisma.product.findMany({
        where: { isActive: true, deletedAt: null },
        select: {
          id: true, name: true, slug: true, price: true, images: true, stock: true,
          sku: true, description: true,
          category: { select: { name: true, slug: true, parent: { select: { slug: true } } } },
        },
        orderBy: { stock: 'desc' },
      }),
      prisma.category.findMany({ select: { slug: true } }),
    ])
    return {
      rows: products.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        price: p.price,
        image: p.images[0],
        stock: p.stock,
        hay: {
          name: p.name.toLowerCase(),
          sku: (p.sku ?? '').toLowerCase(),
          description: (p.description ?? '').slice(0, SEARCH_DESCRIPTION_CHARS).toLowerCase(),
        },
        categoryName: p.category?.name ?? null,
        categorySlug: p.category?.slug ?? null,
        parentCategorySlug: p.category?.parent?.slug ?? null,
      })),
      categorySlugs: categories.map((c) => c.slug),
    }
  },
  'search-index',
  [CACHE_TAGS.search, CACHE_TAGS.products, CACHE_TAGS.categories],
)
