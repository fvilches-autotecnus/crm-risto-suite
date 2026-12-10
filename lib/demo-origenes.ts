import 'server-only'
import type { Contexto } from '@/lib/context'
import { SLUG_DEMO } from '@/lib/demo'

/** Negocios reales a los que la demo les puede copiar el aspecto: id y nombre, ordenados. Un usuario de demo no ve los negocios reales: para él sale de demo_origenes() (solo id y nombre). */
export async function origenesDeDemo(ctx: Contexto): Promise<{ id: string; nombre: string }[]> {
  if (ctx.esSuperadmin) return ctx.negocios.filter((n) => n.slug !== SLUG_DEMO).map((n) => ({ id: n.id, nombre: n.nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  if (!ctx.esDemo) return []
  const { data } = await ctx.supabase.rpc('demo_origenes')
  return ((data ?? []) as { id: string; nombre: string }[]).map((n) => ({ id: n.id, nombre: n.nombre }))
}
