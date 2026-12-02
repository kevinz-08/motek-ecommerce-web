/**
 * Helper cliente para invalidar el caché de Next.js desde componentes admin.
 *
 * Los componentes 'use client' no pueden llamar `revalidateTag` directamente
 * (es server-only). Este helper llama al endpoint `/api/admin/revalidate`
 * que ejecuta la invalidación en el servidor.
 *
 * El error no bloquea al usuario, pero OJO: el caché público no tiene TTL, así que
 * si esto falla la tienda sigue mostrando el dato viejo hasta que se pulse
 * «Refrescar tienda» en /admin/configuracion. Por eso se deja rastro en consola.
 */
export async function revalidateAdminCache(tags: string[]): Promise<void> {
  try {
    const res = await fetch('/api/admin/revalidate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tags }),
    })
    if (!res.ok) console.warn('[revalidate] el servidor rechazó la invalidación', res.status)
  } catch (e) {
    console.warn('[revalidate] no se pudo invalidar el caché', e)
  }
}
