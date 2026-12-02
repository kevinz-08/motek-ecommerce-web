'use client'

/**
 * «Refrescar tienda»: invalida todos los tags del caché público.
 * Necesario tras cambios hechos fuera del panel (scripts de carga, seed,
 * Prisma Studio, SQL directo), porque el caché no tiene TTL.
 */
import { useState } from 'react'
import { ALL_GLOBAL_TAGS } from '@/lib/cache-tags'

export function RefreshStoreCacheButton() {
  const [state, setState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle')

  const refresh = async () => {
    setState('loading')
    try {
      const res = await fetch('/api/admin/revalidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tags: ALL_GLOBAL_TAGS }),
      })
      setState(res.ok ? 'ok' : 'error')
    } catch {
      setState('error')
    }
  }

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={refresh}
        disabled={state === 'loading'}
        className="px-4 py-2 rounded-[var(--radius-md)] bg-[var(--c-accent)] text-white text-sm font-semibold disabled:opacity-60"
      >
        {state === 'loading' ? 'Refrescando…' : 'Refrescar tienda'}
      </button>
      {state === 'ok' && <span className="text-sm text-[var(--c-success)]">Listo: la tienda mostrará datos nuevos en la próxima visita.</span>}
      {state === 'error' && <span className="text-sm text-[var(--c-danger,#c00)]">No se pudo refrescar. Intenta de nuevo.</span>}
    </div>
  )
}
