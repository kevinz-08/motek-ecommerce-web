/**
 * Caché pública sin TTL (README §22): el helper `cached()`, los tags, la invalidación,
 * los endpoints de revalidación, el barajado de destacados y el buscador en memoria.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// ── Mocks de Next / infraestructura (hoisted) ───────────────────────────────────
const m = vi.hoisted(() => ({
  revalidateTag: vi.fn(),
  unstableCache: vi.fn((fn: (...a: unknown[]) => unknown, ..._rest: unknown[]) => fn),
  auth: vi.fn(),
  findBySlug: vi.fn(),
  prisma: {
    product: { findUnique: vi.fn() },
    productDescription: { findUnique: vi.fn() },
    category: { findUnique: vi.fn() },
  },
}))
const { revalidateTag, unstableCache, findBySlug, prisma: prismaMock } = m
const authMock = m.auth

vi.mock('next/cache', () => ({
  revalidateTag: (...a: unknown[]) => m.revalidateTag(...a),
  unstable_cache: (...a: Parameters<typeof m.unstableCache>) => m.unstableCache(...a),
}))
vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: <T,>(fn: T) => fn }))
vi.mock('@/lib/auth', () => ({ auth: () => m.auth() }))
vi.mock('@/infrastructure/repositories/PrismaProductRepository', () => ({
  PrismaProductRepository: class { findBySlug = m.findBySlug; findById = vi.fn() },
}))
vi.mock('@/infrastructure/database/prisma-client', () => ({ prisma: m.prisma }))

import { CACHE_TAGS, productTag, ALL_GLOBAL_TAGS } from '@/lib/cache-tags'
import { cached, getCachedProductDetail } from '@/lib/cache'
import { expireTags, parseTags } from '@/lib/revalidate-server'
import { safeEqual } from '@/lib/safe-compare'
import { pickFeatured } from '@/lib/pick-featured'
import { suggestFromIndex } from '@/lib/search-suggest'
import type { SearchIndex, SearchIndexRow } from '@/lib/cache'
import { POST as adminRevalidate } from '@/app/api/admin/revalidate/route'
import { POST as internalRevalidate } from '@/app/api/internal/revalidate/route'
import { NextRequest } from 'next/server'

beforeEach(() => {
  vi.clearAllMocks()
})

// ── cached() ───────────────────────────────────────────────────────────────────

describe('cached()', () => {
  it('envuelve en unstable_cache SIN TTL (revalidate: false) y con los tags dados', () => {
    cached(async () => 1, 'clave', ['a', 'b'])
    expect(unstableCache).toHaveBeenCalledTimes(1)
    const [, key, opts] = unstableCache.mock.calls[0]!
    expect(key).toEqual(['clave'])
    expect(opts).toEqual({ revalidate: false, tags: ['a', 'b'] })
  })
})

describe('getCachedProductDetail', () => {
  it('lleva products, categories y el tag de la ficha product:<slug>', async () => {
    findBySlug.mockResolvedValue(null)
    await getCachedProductDetail('aceite-x')
    const [, , opts] = unstableCache.mock.calls[0]!
    expect((opts as { tags: string[] }).tags).toEqual(
      expect.arrayContaining([CACHE_TAGS.products, CACHE_TAGS.categories, productTag('aceite-x')]),
    )
    expect((opts as { revalidate: unknown }).revalidate).toBe(false)
  })

  it('producto inexistente → null (la excepción interna evita que se cachee el 404)', async () => {
    findBySlug.mockResolvedValue(null)
    await expect(getCachedProductDetail('no-existe')).resolves.toBeNull()
  })

  it('producto inactivo → null', async () => {
    findBySlug.mockResolvedValue({ id: 'p1', isActive: false })
    await expect(getCachedProductDetail('inactivo')).resolves.toBeNull()
  })

  it('arma ficha, descripción estructurada > columna > producto, beneficios y categoría', async () => {
    findBySlug.mockResolvedValue({ id: 'p1', isActive: true, categoryId: 'c1', description: 'desc producto', slug: 's' })
    prismaMock.product.findUnique.mockResolvedValue({ description: 'desc columna' })
    prismaMock.productDescription.findUnique.mockResolvedValue({
      generalDescription: 'desc estructurada',
      benefits: [{ id: 'b1', descriptionId: 'd1', title: 't', body: 'x', order: 0 }],
    })
    prismaMock.category.findUnique.mockResolvedValue({ name: 'Aceites', slug: 'aceites' })
    const detail = await getCachedProductDetail('s')
    expect(detail?.description).toBe('desc estructurada')
    expect(detail?.benefits).toHaveLength(1)
    expect(detail?.category).toEqual({ name: 'Aceites', slug: 'aceites' })

    prismaMock.productDescription.findUnique.mockResolvedValue(null)
    expect((await getCachedProductDetail('s'))?.description).toBe('desc columna')
  })
})

// ── Tags ───────────────────────────────────────────────────────────────────────

describe('cache-tags', () => {
  it('productTag y ALL_GLOBAL_TAGS (lo que invalida «Refrescar tienda»)', () => {
    expect(productTag('abc')).toBe('product:abc')
    expect(ALL_GLOBAL_TAGS).toEqual(expect.arrayContaining(['products', 'categories', 'home', 'catalog', 'hero', 'motorcycles', 'settings', 'cities', 'search']))
    expect(ALL_GLOBAL_TAGS.some((t) => t.startsWith('product:'))).toBe(false)
  })
})

// ── expireTags / parseTags / safeEqual ─────────────────────────────────────────

describe('expireTags', () => {
  it('invalida cada tag con { expire: 0 } (no con "max") y sin duplicados', () => {
    expireTags(['products', 'products', 'product:x'])
    expect(revalidateTag).toHaveBeenCalledTimes(2)
    expect(revalidateTag).toHaveBeenCalledWith('products', { expire: 0 })
    expect(revalidateTag).toHaveBeenCalledWith('product:x', { expire: 0 })
  })
})

describe('parseTags', () => {
  it.each([
    [null], [undefined], ['x'], [{}], [{ tags: 'products' }], [{ tags: [] }],
    [{ tags: [1] }], [{ tags: [''] }], [{ tags: ['a'.repeat(257)] }],
    [{ tags: Array.from({ length: 101 }, (_, i) => `t${i}`) }],
  ])('rechaza %j', (body) => {
    expect(parseTags(body)).toBeNull()
  })

  it('acepta un string[] válido', () => {
    expect(parseTags({ tags: ['products', 'product:x'] })).toEqual(['products', 'product:x'])
  })
})

describe('safeEqual', () => {
  it('compara secretos sin importar la longitud', () => {
    expect(safeEqual('abc', 'abc')).toBe(true)
    expect(safeEqual('abc', 'abd')).toBe(false)
    expect(safeEqual('abc', 'abcd')).toBe(false)
    expect(safeEqual('', 'a')).toBe(false)
  })
})

// ── Endpoints ──────────────────────────────────────────────────────────────────

function req(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost/api/x/revalidate', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

describe('POST /api/admin/revalidate', () => {
  it('403 sin sesión o sin rol ADMIN, y no invalida nada', async () => {
    authMock.mockResolvedValue(null)
    expect((await adminRevalidate(req({ tags: ['products'] }))).status).toBe(403)
    authMock.mockResolvedValue({ user: { role: 'CUSTOMER' } })
    expect((await adminRevalidate(req({ tags: ['products'] }))).status).toBe(403)
    expect(revalidateTag).not.toHaveBeenCalled()
  })

  it('400 con cuerpo inválido (también JSON roto)', async () => {
    authMock.mockResolvedValue({ user: { role: 'ADMIN' } })
    expect((await adminRevalidate(req({ tags: 'products' }))).status).toBe(400)
    expect((await adminRevalidate(req('{no-json'))).status).toBe(400)
    expect(revalidateTag).not.toHaveBeenCalled()
  })

  it('200 con ADMIN: invalida con expire 0', async () => {
    authMock.mockResolvedValue({ user: { role: 'ADMIN' } })
    const res = await adminRevalidate(req({ tags: ['hero', 'product:x'] }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ revalidated: ['hero', 'product:x'] })
    expect(revalidateTag).toHaveBeenCalledWith('hero', { expire: 0 })
    expect(revalidateTag).toHaveBeenCalledWith('product:x', { expire: 0 })
  })
})

describe('POST /api/internal/revalidate', () => {
  beforeEach(() => { process.env['INTERNAL_API_SECRET'] = 'secreto-interno' })
  afterEach(() => { delete process.env['INTERNAL_API_SECRET'] })

  it('401 sin header, con secreto equivocado o sin secreto configurado', async () => {
    expect((await internalRevalidate(req({ tags: ['products'] }))).status).toBe(401)
    expect((await internalRevalidate(req({ tags: ['products'] }, { 'x-internal-secret': 'otro' }))).status).toBe(401)
    delete process.env['INTERNAL_API_SECRET']
    expect((await internalRevalidate(req({ tags: ['products'] }, { 'x-internal-secret': '' }))).status).toBe(401)
    expect(revalidateTag).not.toHaveBeenCalled()
  })

  it('400 con cuerpo inválido', async () => {
    expect((await internalRevalidate(req({ tags: [] }, { 'x-internal-secret': 'secreto-interno' }))).status).toBe(400)
  })

  it('200 con el secreto correcto: invalida con expire 0', async () => {
    const res = await internalRevalidate(req({ tags: ['product:aceite', 'products'] }, { 'x-internal-secret': 'secreto-interno' }))
    expect(res.status).toBe(200)
    expect(revalidateTag).toHaveBeenCalledWith('product:aceite', { expire: 0 })
    expect(revalidateTag).toHaveBeenCalledWith('products', { expire: 0 })
  })
})

// ── Destacados: barajado en cliente ────────────────────────────────────────────

describe('pickFeatured', () => {
  const pool = Array.from({ length: 12 }, (_, i) => i)

  it('semilla 0 (servidor e hidratación): orden estable, los primeros N', () => {
    expect(pickFeatured(pool, 6, 0)).toEqual([0, 1, 2, 3, 4, 5])
    expect(pickFeatured(pool, 6, 0)).toEqual(pickFeatured(pool, 6, 0))
  })

  it('misma semilla → mismo resultado; distinta semilla → otro orden', () => {
    expect(pickFeatured(pool, 6, 123)).toEqual(pickFeatured(pool, 6, 123))
    expect(pickFeatured(pool, 6, 123)).not.toEqual(pickFeatured(pool, 6, 987654))
  })

  it('devuelve N elementos del pool, sin repetir, y no muta el pool', () => {
    const copy = pool.slice()
    const out = pickFeatured(pool, 6, 42)
    expect(out).toHaveLength(6)
    expect(new Set(out).size).toBe(6)
    expect(out.every((x) => pool.includes(x))).toBe(true)
    expect(pool).toEqual(copy)
  })

  it('pool menor que N: devuelve todo el pool', () => {
    expect(pickFeatured([1, 2], 6, 5)).toHaveLength(2)
  })
})

// ── Buscador en memoria ────────────────────────────────────────────────────────

function row(over: Partial<SearchIndexRow> & { id: string; name: string }): SearchIndexRow {
  return {
    slug: over.id, price: 1000, image: undefined, stock: 5,
    hay: { name: over.name.toLowerCase(), sku: '', description: '' },
    categoryName: null, categorySlug: null, parentCategorySlug: null, ...over,
  }
}

describe('suggestFromIndex', () => {
  const index: SearchIndex = {
    categorySlugs: ['aceites', 'llantas', 'repuestos'],
    rows: [
      row({ id: 'a1', name: 'Aceite 10W40', categorySlug: 'aceites', hay: { name: 'aceite 10w40', sku: 'ac-1', description: 'sintético para motor' } }),
      row({ id: 'a2', name: 'Aceite 20W50', categorySlug: 'aceites', hay: { name: 'aceite 20w50', sku: 'ac-2', description: 'mineral' } }),
      row({ id: 'l1', name: 'Llanta 90/90', categorySlug: 'llantas-calle', parentCategorySlug: 'llantas', hay: { name: 'llanta 90/90', sku: 'll-1', description: '' } }),
      row({ id: 'r1', name: 'Filtro de aceite', categorySlug: 'repuestos', hay: { name: 'filtro de aceite', sku: 'fi-1', description: '' } }),
    ],
  }

  it('palabra libre: busca en nombre, descripción y SKU (insensible a mayúsculas por el índice)', () => {
    expect(suggestFromIndex(index, 'sintético').map((r) => r.id)).toEqual(['a1'])
    expect(suggestFromIndex(index, 'AC-2'.toLowerCase()).map((r) => r.id)).toEqual(['a2'])
  })

  it('todas las palabras deben coincidir', () => {
    expect(suggestFromIndex(index, 'filtro 10w40')).toEqual([])
  })

  it('una palabra que es categoría restringe por esa categoría', () => {
    const ids = suggestFromIndex(index, 'aceites').map((r) => r.id)
    expect(ids).toEqual(['a1', 'a2'])
  })

  it('la categoría padre incluye a las hijas', () => {
    expect(suggestFromIndex(index, 'llantas').map((r) => r.id)).toEqual(['l1'])
  })

  it('máximo 6 resultados y respeta el orden del índice (stock desc)', () => {
    const big: SearchIndex = {
      categorySlugs: [],
      rows: Array.from({ length: 20 }, (_, i) => row({ id: `p${i}`, name: 'Bujia NGK', hay: { name: 'bujia ngk', sku: '', description: '' } })),
    }
    const out = suggestFromIndex(big, 'bujia')
    expect(out).toHaveLength(6)
    expect(out.map((r) => r.id)).toEqual(['p0', 'p1', 'p2', 'p3', 'p4', 'p5'])
  })
})
