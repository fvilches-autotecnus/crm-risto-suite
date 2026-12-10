import 'server-only'
import type { Contexto } from '@/lib/context'
import { SLUG_DEMO } from '@/lib/demo'

/** Negocios reales a los que la demo les puede copiar el aspecto: id y nombre, ordenados. Solo el superadmin: un usuario de demo trabaja únicamente con «Demo Resto». */
export async function origenesDeDemo(ctx: Contexto): Promise<{ id: string; nombre: string }[]> {
  if (!ctx.esSuperadmin) return []
  return ctx.negocios.filter((n) => n.slug !== SLUG_DEMO).map((n) => ({ id: n.id, nombre: n.nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}
