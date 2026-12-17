'use server'

import { UUID } from '@/lib/validar'
import { revalidatePath } from 'next/cache'
import { getContexto } from '@/lib/context'
import type { ActionResult } from './actions'

const fail = (error: string): ActionResult => ({ ok: false, error })

async function permiso() {
  const ctx = await getContexto()
  if (!ctx.modulosActivos.rrpp) return { ctx, error: 'Este negocio no tiene el módulo de RRPP' }
  if (!ctx.puedeAdministrar) return { ctx, error: 'Solo dueños y administradores pueden cambiar la lista de RRPP' }
  return { ctx, error: null as string | null }
}

export async function agregarRrpp(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  const nombre = String(fd.get('nombre') ?? '').replace(/\s+/g, ' ').trim().toUpperCase()
  if (!nombre) return fail('Escribí el nombre')
  if (nombre.length > 40) return fail('El nombre es muy largo (máximo 40 letras)')
  const { error: e } = await ctx.supabase.from('rrpp').insert({ negocio_id: ctx.negocio.id, nombre })
  if (e) return fail(e.code === '23505' ? 'Ese nombre ya está en la lista' : 'No se pudo agregar')
  revalidatePath('/', 'layout')
  return { ok: true }
}

export async function quitarRrpp(id: string): Promise<ActionResult> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  if (!UUID.test(id)) return fail('RRPP no válido')
  const { error: e } = await ctx.supabase.from('rrpp').delete().eq('id', id).eq('negocio_id', ctx.negocio.id)
  if (e) return fail('No se pudo quitar')
  revalidatePath('/', 'layout')
  return { ok: true }
}

/** El RRPP que aparece puesto en las reservas nuevas de quien no tiene uno propio (vacío = OFICIAL, si está en la lista). */
export async function rrppPorDefecto(id: string): Promise<ActionResult> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  if (id && !UUID.test(id)) return fail('RRPP no válido')
  const { error: e1 } = await ctx.supabase.from('rrpp').update({ por_defecto: false }).eq('negocio_id', ctx.negocio.id).eq('por_defecto', true)
  const { error: e2 } = !e1 && id ? await ctx.supabase.from('rrpp').update({ por_defecto: true }).eq('id', id).eq('negocio_id', ctx.negocio.id) : { error: null }
  if (e1 || e2) return fail('No se pudo guardar')
  revalidatePath('/', 'layout')
  return { ok: true }
}

/** Vincula un usuario del negocio con un RRPP (vacío = sin vincular: le aparece el de por defecto). */
export async function vincularRrpp(userId: string, rrppId: string): Promise<ActionResult> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  if (!UUID.test(userId) || (rrppId && !UUID.test(rrppId))) return fail('Dato no válido')
  if (userId !== ctx.userId) {
    const { data: m } = await ctx.supabase.from('membresias').select('user_id').eq('negocio_id', ctx.negocio.id).eq('user_id', userId).maybeSingle()
    if (!m) return fail('Ese usuario no es de este negocio')
  }
  const { error: e } = rrppId
    ? await ctx.supabase.from('rrpp_usuarios').upsert({ negocio_id: ctx.negocio.id, user_id: userId, rrpp_id: rrppId }, { onConflict: 'negocio_id,user_id' })
    : await ctx.supabase.from('rrpp_usuarios').delete().eq('negocio_id', ctx.negocio.id).eq('user_id', userId)
  if (e) return fail('No se pudo guardar')
  revalidatePath('/', 'layout')
  return { ok: true }
}
