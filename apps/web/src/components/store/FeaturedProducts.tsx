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

const subscribe = () => () => {}

let clientSeed: number | null = null
function getClientSeed(): number {
  if (clientSeed === null) clientSeed = (Math.random() * 0xffffffff) >>> 0 || 1
  return clientSeed
}
const getServerSeed = () => 0

/** PRNG determinístico (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Elige `count` productos del pool. Con semilla 0 no baraja (orden del servidor). */
export function pickFeatured<T>(pool: T[], count: number, seed: number): T[] {
  if (seed === 0) return pool.slice(0, count)
  const rand = mulberry32(seed)
  const copy = pool.slice()
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j]!, copy[i]!]
  }
  return copy.slice(0, count)
}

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
