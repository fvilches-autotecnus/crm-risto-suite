'use server'

import { revalidatePath } from 'next/cache'
import { getContexto } from '@/lib/context'
import { falloAlcance } from '@/lib/config-tecnica'
import { limpiarCampana } from '@/lib/promos'
import { sinTildes, UUID } from '@/lib/validar'
import type { ActionResult } from './actions'

const fail = (error: string): ActionResult => ({ ok: false, error })

async function autorizar() {
  const ctx = await getContexto()
  if (!ctx.modulosActivos.reservas) return { error: 'Este negocio no tiene reservas' } as const
  if (!ctx.puedeAdministrar || !ctx.sinRestriccionSede) return { error: 'Solo dueños y administradores pueden cambiar los enlaces' } as const
  const e = falloAlcance(ctx)
  return e ? ({ error: e } as const) : ({ ctx } as const)
}

/** Guarda una fuente (Instagram, sitio web…): su código es el que viaja en el enlace (?c=…) y queda anotado en la reserva. */
export async function agregarFuente(nombre: string): Promise<ActionResult> {
  const a = await autorizar()
  if ('error' in a) return fail(a.error as string)
  const n = String(nombre ?? '').trim().replace(/\s+/g, ' ')
  const codigo = limpiarCampana(sinTildes(n))
  if (!n || n.length > 40 || !codigo) return fail('Escribí un nombre de hasta 40 letras (con al menos una letra o número)')
  const { count } = await a.ctx.supabase.from('reserva_fuentes').select('id', { count: 'exact', head: true }).eq('negocio_id', a.ctx.negocio.id)
  if ((count ?? 0) >= 20) return fail('Hasta 20 enlaces')
  const { error } = await a.ctx.supabase.from('reserva_fuentes').insert({ negocio_id: a.ctx.negocio.id, nombre: n, codigo })
  if (error) return fail(error.code === '23505' ? 'Ya tenés un enlace con ese nombre' : 'No se pudo guardar el enlace')
  revalidatePath('/configuracion'); revalidatePath('/metricas')
  return { ok: true }
}

/** Quita la fuente de la lista. El enlace ya compartido sigue andando y las reservas conservan su marca. */
export async function quitarFuente(id: string): Promise<ActionResult> {
  const a = await autorizar()
  if ('error' in a) return fail(a.error as string)
  if (!UUID.test(String(id))) return fail('Dato no válido')
  const { error } = await a.ctx.supabase.from('reserva_fuentes').delete().eq('negocio_id', a.ctx.negocio.id).eq('id', id)
  if (error) return fail('No se pudo quitar el enlace')
  revalidatePath('/configuracion'); revalidatePath('/metricas')
  return { ok: true }
}
