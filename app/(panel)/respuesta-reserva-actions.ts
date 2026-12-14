'use server'

import { getContexto } from '@/lib/context'
import { falloAlcance } from '@/lib/config-tecnica'
import { falloReglas, leerReglas } from '@/lib/respuesta-reserva'
import type { ActionResult } from './actions'

const fail = (error: string): ActionResult => ({ ok: false, error })

/** Guarda las reglas de qué responde el bot al pedir reserva. Se guarda solo mientras se edita. */
export async function guardarRespuestaReserva(reglas: unknown): Promise<ActionResult> {
  const ctx = await getContexto()
  if (!ctx.modulosActivos.reservas) return fail('Este negocio no tiene reservas')
  if ((ctx.negocio.modulos as Record<string, unknown> | null)?.respuesta_reserva_bot !== true) return fail('Este negocio no tiene esta función')
  if (!ctx.puedeAdministrar) return fail('Solo dueños y administradores pueden cambiar las respuestas del bot')
  { const e = falloAlcance(ctx); if (e) return fail(e) }
  if (!Array.isArray(reglas) || reglas.length > 20) return fail('Los datos no son válidos')
  const limpias = leerReglas(reglas)
  const e = falloReglas(limpias)
  if (e) return fail(e)
  const { data, error } = await ctx.supabase.from('reservas_web_config').upsert({ negocio_id: ctx.negocio.id, bot_reserva_reglas: limpias }, { onConflict: 'negocio_id' }).select('negocio_id')
  if (error || !data?.length) return fail('No se pudo guardar')
  return { ok: true }
}
