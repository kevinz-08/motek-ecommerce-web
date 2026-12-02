import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@motek/database', () => ({
  prisma: { $connect: vi.fn(), $disconnect: vi.fn() },
  PrismaClient: vi.fn(),
}))

import { StorefrontCacheService } from '../infrastructure/services/StorefrontCacheService'

function makeService(items: Array<{ slug: string; stock: number }> | Error) {
  const findMany = items instanceof Error
    ? vi.fn().mockRejectedValue(items)
    : vi.fn().mockResolvedValue(items.map((product) => ({ product })))
  return new StorefrontCacheService({ client: { orderItem: { findMany } } } as never)
}

describe('StorefrontCacheService', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    process.env['INTERNAL_API_SECRET'] = 'secreto-interno'
    process.env['FRONTEND_URL'] = 'https://tienda.test'
    fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }))
  })
  afterEach(() => {
    vi.restoreAllMocks()
    delete process.env['INTERNAL_API_SECRET']
    delete process.env['FRONTEND_URL']
  })

  const sentTags = () => JSON.parse((fetchSpy.mock.calls[0]![1] as RequestInit).body as string).tags as string[]

  it('llama al endpoint interno con x-internal-secret y timeout', async () => {
    await makeService([{ slug: 'aceite-10w40', stock: 9 }]).revalidateOrderProducts('o1')
    const [url, init] = fetchSpy.mock.calls[0]! as [string, RequestInit]
    expect(url).toBe('https://tienda.test/api/internal/revalidate')
    expect((init.headers as Record<string, string>)['x-internal-secret']).toBe('secreto-interno')
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('stock sobrante (> 1): invalida solo la ficha, NO el tag global products', async () => {
    await makeService([{ slug: 'aceite-10w40', stock: 9 }]).revalidateOrderProducts('o1')
    expect(sentTags()).toEqual(['product:aceite-10w40'])
  })

  it.each([0, 1])('stock %i (agotado / última unidad): añade el tag global products', async (stock) => {
    await makeService([{ slug: 'filtro-x', stock }]).revalidateOrderProducts('o1')
    expect(sentTags()).toEqual(['product:filtro-x', 'products'])
  })

  it('broad (anulación/devolución repone stock): siempre añade products', async () => {
    await makeService([{ slug: 'llanta-90', stock: 40 }]).revalidateOrderProducts('o1', { broad: true })
    expect(sentTags()).toEqual(['product:llanta-90', 'products'])
  })

  it('deduplica la ficha cuando un pedido repite producto', async () => {
    await makeService([{ slug: 'a', stock: 5 }, { slug: 'a', stock: 5 }, { slug: 'b', stock: 5 }]).revalidateOrderProducts('o1')
    expect(sentTags()).toEqual(['product:a', 'product:b'])
  })

  it('pedido sin items: no llama al endpoint', async () => {
    await makeService([]).revalidateOrderProducts('o1')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('best-effort: no lanza si falla la BD, el fetch o responde 500', async () => {
    await expect(makeService(new Error('db')).revalidateOrderProducts('o1')).resolves.toBeUndefined()
    fetchSpy.mockRejectedValueOnce(new Error('timeout'))
    await expect(makeService([{ slug: 'a', stock: 1 }]).revalidateOrderProducts('o1')).resolves.toBeUndefined()
    fetchSpy.mockResolvedValueOnce(new Response('x', { status: 500 }))
    await expect(makeService([{ slug: 'a', stock: 1 }]).revalidateOrderProducts('o1')).resolves.toBeUndefined()
  })

  it('sin INTERNAL_API_SECRET no llama a nadie y no lanza', async () => {
    delete process.env['INTERNAL_API_SECRET']
    await expect(makeService([]).revalidateTags(['products'])).resolves.toBeUndefined()
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
