'use server'

import { revalidatePath } from 'next/cache'
import { getContexto } from '@/lib/context'
import { MAX_NUMEROS, haySoloNumeros, leerSoloNumeros } from '@/lib/solo-numeros'
import { createAdminClient } from '@/lib/supabase/server'
import type { ActionResult } from './actions'

const fail = (error: string): ActionResult => ({ ok: false, error })

/** Cambia la lista de chats exceptuados. Mismo permiso que el botón de apagar el bot (encargado o superior). */
async function cambiar(fn: (numeros: string[]) => string[] | string): Promise<ActionResult> {
  const ctx = await getContexto()
  if (!ctx.puedeApagarBot) return fail('No tenés permiso para cambiar esto')
  if (!ctx.sinRestriccionSede) return fail('Solo alguien con acceso a todas las sedes puede cambiarlo')
  const admin = createAdminClient()
  const { data } = await admin.from('negocios').select('modulos').eq('id', ctx.negocio.id).single()
  if (!data) return fail('No se pudo leer el negocio')
  if (!haySoloNumeros(data.modulos)) return fail('El bot de este negocio todavía no tiene esta función')
  const actual = leerSoloNumeros(data.modulos)
  const numeros = fn(actual.numeros)
  if (typeof numeros === 'string') return fail(numeros)
  const { error } = await admin.from('negocios').update({ modulos: { ...(data.modulos as Record<string, unknown>), solo_numeros: { ...actual, numeros } } }).eq('id', ctx.negocio.id)
  if (error) return fail('No se pudo guardar')
  revalidatePath('/', 'layout')
  return { ok: true }
}

export async function agregarNumeroHabilitado(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const tel = String(fd.get('telefono') ?? '').replace(/\D/g, '')
  if (tel.length < 10 || tel.length > 15) return fail('Completá el teléfono con código de país, área y número')
  return cambiar((l) => (l.includes(tel) ? 'Ese número ya está en la lista' : l.length >= MAX_NUMEROS ? `Se pueden cargar hasta ${MAX_NUMEROS} números` : [...l, tel]))
}

export async function quitarNumeroHabilitado(tel: string): Promise<ActionResult> {
  return cambiar((l) => l.filter((x) => x !== tel))
}
