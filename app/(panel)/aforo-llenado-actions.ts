'use server'

import { revalidatePath } from 'next/cache'
import { cargarReglas } from '@/lib/aforo'
import { turnosLlenables } from '@/lib/aforo-llenado'
import { getContexto } from '@/lib/context'
import { formatoHoraDe, hoyEn } from '@/lib/fechas'
import { cargarOpciones } from '@/lib/sedes'
import type { ActionResult } from './actions'

const fail = (error: string): ActionResult => ({ ok: false, error })
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/

/**
 * «Llenar el aforo» de un turno del inicio: el sitio de reservas y el bot dejan de ofrecerlo (igual que un turno completo por aforo).
 * No frena las reservas que se cargan a mano en el panel. Solo en negocios que tienen la función (`modulos.llenar_aforo`).
 */
export async function llenarAforo(input: { fecha: string; desde: string | null; hasta: string | null }): Promise<ActionResult> {
  const ctx = await getContexto()
  if (!ctx.negocio.modulos?.llenar_aforo) return fail('Este negocio no tiene esta función')
  if (!ctx.puedeEscribir) return fail('No tenés permiso para cambiar el aforo')
  if (!FECHA_RE.test(input.fecha)) return fail('La fecha no es válida')
  if (input.fecha < hoyEn(ctx.negocio.zona_horaria)) return fail('Solo se puede llenar el aforo de hoy o de días que vienen')
  // el turno tiene que ser uno de los que muestra el inicio (una franja de las reglas de aforo)
  const reglas = (await cargarReglas(ctx)).filter((g) => !ctx.sede || !g.sucursal_id || g.sucursal_id === ctx.sede.id)
  const op = await cargarOpciones(ctx)
  const turno = turnosLlenables(reglas, input.fecha, op.porTurno, formatoHoraDe(ctx.negocio.zona_horaria)).find((t) => t.desde === input.desde && t.hasta === input.hasta)
  if (!turno) return fail('Ese turno no existe en el aforo de ese día')
  const { error } = await ctx.supabase.from('aforo_llenado').insert({
    negocio_id: ctx.negocio.id, sucursal_id: ctx.sede?.id ?? null, fecha: input.fecha, hora_desde: turno.desde, hora_hasta: turno.hasta, incluye_hasta: turno.incluye, creado_por: ctx.userId,
  })
  if (error && error.code !== '23505') return fail('No se pudo marcar el turno como completo')   // 23505: ya estaba marcado
  revalidatePath('/')
  return { ok: true }
}

/** Saca la marca: el turno vuelve a ofrecerse según el aforo real. */
export async function reabrirAforo(id: string): Promise<ActionResult> {
  const ctx = await getContexto()
  if (!ctx.negocio.modulos?.llenar_aforo) return fail('Este negocio no tiene esta función')
  if (!ctx.puedeEscribir) return fail('No tenés permiso para cambiar el aforo')
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail('La marca no es válida')
  const { error } = await ctx.supabase.from('aforo_llenado').delete().eq('id', id).eq('negocio_id', ctx.negocio.id)
  if (error) return fail('No se pudo reabrir el turno')
  revalidatePath('/')
  return { ok: true }
}
