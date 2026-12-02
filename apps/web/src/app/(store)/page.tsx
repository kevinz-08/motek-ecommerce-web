import type { Metadata } from 'next'

export { default } from './home'

export const metadata: Metadata = {
  alternates: { canonical: '/' },
}

// Red de seguridad: el refresco real es por tag (ver lib/cache.ts).
export const revalidate = 86400
