'use client'

/**
 * Productos destacados de la home.
 *
 * El servidor cachea un pool determinístico (ver `getCachedFeaturedProducts`) y
 * el navegador elige y baraja los que muestra, así la rotación no cuesta
 * queries a Neon (antes: ORDER BY RANDOM() en el servidor).
 *
 * Sin romper la hidratación: `useSyncExternalStore` devuelve semilla 0 en el
 * servidor y durante la hidratación (orden estable: los primeros N del pool) y,
 * ya en el cliente, una semilla aleatoria que dispara el barajado.
 */
import { useSyncExternalStore } from 'react'
import type { Product } from '@motek/domain'
import { ProductCard } from './ProductCard'
import { pickFeatured } from '@/lib/pick-featured'

const subscribe = () => () => {}

let clientSeed: number | null = null
function getClientSeed(): number {
  if (clientSeed === null) clientSeed = (Math.random() * 0xffffffff) >>> 0 || 1
  return clientSeed
}
const getServerSeed = () => 0

export function FeaturedProducts({ pool, count }: { pool: Product[]; count: number }) {
  const seed = useSyncExternalStore(subscribe, getClientSeed, getServerSeed)
  const products = pickFeatured(pool, count, seed)

  return (
    <div className="flex items-stretch gap-4 md:gap-6 overflow-x-auto scrollbar-hide pb-2">
      {products.map((product, index) => (
        <div key={product.id} className="shrink-0 w-[45vw] sm:w-[220px] md:w-[240px]">
          <ProductCard product={product} priority={index < 2} />
        </div>
      ))}
    </div>
  )
}
