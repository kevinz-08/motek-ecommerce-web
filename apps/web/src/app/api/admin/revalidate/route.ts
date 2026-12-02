import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { expireTags, parseTags } from '@/lib/revalidate-server'

/**
 * Invalidación del caché público desde el panel admin (sesión ADMIN).
 * POST /api/admin/revalidate  { tags: string[] }
 */
export async function POST(req: NextRequest) {
  const session = await auth()
  if (!session?.user || session.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const tags = parseTags(await req.json().catch(() => null))
  if (!tags) {
    return NextResponse.json({ error: 'tags must be a non-empty string[]' }, { status: 400 })
  }

  expireTags(tags)
  return NextResponse.json({ revalidated: tags })
}
