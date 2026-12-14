'use server'

import { UUID } from '@/lib/validar'
import { revalidatePath } from 'next/cache'
import { getContexto } from '@/lib/context'
import type { ActionResult } from './actions'

const fail = (error: string): ActionResult => ({ ok: false, error })

/**
 * Módulo «Asistencia»: anota cuántas personas vinieron y (si el negocio no usa el plano de «Salón y mesas») en qué mesa se sentaron.
 * `personas` null = sin marcar (sirve para dejar anotada la mesa de antemano). `mesa` undefined = no se toca.
 */
export async function guardarAsistencia(reservaId: string, personas: number | null, mesa?: string | null): Promise<ActionResult> {
  const ctx = await getContexto()
  if (!ctx.modulosActivos.asistencia) return fail('Este negocio no tiene el módulo de Asistencia')
  if (!ctx.puedeEscribir) return fail('Tu usuario es de solo lectura')
  if (!UUID.test(reservaId)) return fail('Reserva no válida')
  if (personas !== null && !(Number.isInteger(personas) && personas >= 1 && personas <= 10000)) return fail('Indicá cuántas personas vinieron')
  const { data: r } = await ctx.supabase.from('reservas').select('asistio_en, asistencia_personas').eq('id', reservaId).eq('negocio_id', ctx.negocio.id).maybeSingle()
  if (!r) return fail('Reserva no encontrada')
  // «Llegó» (fidelización y salón) acompaña a la cantidad; quitar la cantidad solo borra la llegada que se había anotado acá.
  const asistio_en = personas !== null ? (r.asistio_en ?? new Date().toISOString()) : r.asistencia_personas !== null ? null : r.asistio_en
  const cambios: Record<string, unknown> = { asistencia_personas: personas, asistio_en }
  if (mesa !== undefined) cambios.mesa_anotada = String(mesa ?? '').trim().slice(0, 30) || null
  const { data, error } = await ctx.supabase.from('reservas').update(cambios).eq('id', reservaId).eq('negocio_id', ctx.negocio.id).select('id').maybeSingle()
  if (error || !data) return fail('No se pudo guardar la asistencia')
  revalidatePath('/'); revalidatePath('/reservas'); revalidatePath('/mesas')
  return { ok: true }
}
