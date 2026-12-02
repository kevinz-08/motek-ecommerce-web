import type { MetadataRoute } from 'next'
import { getCachedSitemapProducts } from '@/lib/cache'

// Red de seguridad: el refresco real es por el tag `products`.
export const revalidate = 86400

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://motek-store.vercel.app'

const STATIC_ROUTES: MetadataRoute.Sitemap = [
  {
    url: BASE_URL,
    changeFrequency: 'daily',
    priority: 1.0,
  },
  {
    url: `${BASE_URL}/catalogo`,
    changeFrequency: 'daily',
    priority: 0.9,
  },
  // /auth/* no va aquí: robots.ts lo bloquea y Search Console marca como error
  // una URL del sitemap que robots.txt no deja rastrear.
]

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const products = await getCachedSitemapProducts()

  const productRoutes: MetadataRoute.Sitemap = products.map((p) => ({
    url: `${BASE_URL}/producto/${p.slug}`,
    lastModified: new Date(p.updatedAt),
    changeFrequency: 'weekly',
    priority: 0.7,
  }))

  return [...STATIC_ROUTES, ...productRoutes]
}
