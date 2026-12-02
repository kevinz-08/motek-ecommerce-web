import { NextRequest, NextResponse } from 'next/server'
import { getCachedCities } from '@/lib/cache'

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get('q')?.trim() ?? ''

  if (q.length < 2) {
    return NextResponse.json([])
  }

  // El catálogo completo vive en caché (tag `cities`); el filtro por texto es en memoria.
  // serviceStatus: el selector muestra las ciudades suspendidas por Vendelo
  // sin permitir elegirlas (CreateOrder también las rechaza en el dominio).
  const needle = q.toLowerCase()
  const cities = (await getCachedCities())
    .filter((c) => c.name.toLowerCase().includes(needle))
    .slice(0, 10)

  return NextResponse.json(cities)
}
