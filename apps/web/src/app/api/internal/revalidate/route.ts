import { NextRequest, NextResponse } from 'next/server'
import { expireTags, parseTags } from '@/lib/revalidate-server'
import { safeEqual } from '@/lib/safe-compare'

/**
 * Endpoint interno de invalidación del caché público. Solo acepta peticiones
 * del API NestJS con el header x-internal-secret correcto (comparación en
 * tiempo constante). La API lo llama tras pagos, pedidos contra entrega,
 * reconciliaciones y devoluciones (StorefrontCacheService) y tras sincronizar
 * ciudades de Vendelo.
 *
 * POST /api/internal/revalidate
 * Headers: x-internal-secret: <INTERNAL_API_SECRET>
 * Body: { tags: string[] }
 */
export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-internal-secret')
  const expected = process.env['INTERNAL_API_SECRET']

  if (!secret || !expected || !safeEqual(secret, expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const tags = parseTags(await req.json().catch(() => null))
  if (!tags) {
    return NextResponse.json({ error: 'tags must be a non-empty string[]' }, { status: 400 })
  }

  expireTags(tags)
  return NextResponse.json({ revalidated: tags })
}
