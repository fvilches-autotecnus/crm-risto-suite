'use server'

import { revalidatePath } from 'next/cache'
import { getContexto } from '@/lib/context'
import { MAX_NUMEROS, haySoloNumeros, leerSoloNumeros, type SoloNumeros } from '@/lib/solo-numeros'
import { createAdminClient } from '@/lib/supabase/server'
import type { ActionResult } from './actions'

const fail = (error: string): ActionResult => ({ ok: false, error })

/** Cambia la lista del negocio. Lo puede hacer quien puede apagar el bot o reconectar su WhatsApp (encargado o superior). */
async function cambiar(fn: (actual: SoloNumeros) => SoloNumeros | string): Promise<ActionResult> {
  const ctx = await getContexto()
  if (!ctx.puedeReconectar && !ctx.puedeApagarBot) return fail('No tenés permiso para cambiar esto')
  if (!ctx.sesionesWaha.length) return fail('Este negocio no tiene un bot de WhatsApp conectado al CRM')
  if (!ctx.sinRestriccionSede) return fail('Solo alguien con acceso a todas las sedes puede cambiarlo')
  const admin = createAdminClient()
  const { data } = await admin.from('negocios').select('modulos').eq('id', ctx.negocio.id).single()
  if (!data) return fail('No se pudo leer el negocio')
  if (!haySoloNumeros(data.modulos)) return fail('El bot de este negocio todavía no tiene esta función')
  const nuevo = fn(leerSoloNumeros(data.modulos))
  if (typeof nuevo === 'string') return fail(nuevo)
  const { error } = await admin.from('negocios').update({ modulos: { ...(data.modulos as Record<string, unknown>), solo_numeros: nuevo } }).eq('id', ctx.negocio.id)
  if (error) return fail('No se pudo guardar')
  revalidatePath('/', 'layout')
  return { ok: true }
}

export async function activarSoloNumeros(activo: boolean): Promise<ActionResult> {
  return cambiar((a) => ({ ...a, activo: activo === true }))
}

export async function agregarNumeroHabilitado(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const tel = String(fd.get('telefono') ?? '').replace(/\D/g, '')
  if (tel.length < 10 || tel.length > 15) return fail('Completá el teléfono con código de país, área y número')
  return cambiar((a) => (a.numeros.includes(tel) ? 'Ese número ya está en la lista' : a.numeros.length >= MAX_NUMEROS ? `Se pueden cargar hasta ${MAX_NUMEROS} números` : { ...a, numeros: [...a.numeros, tel] }))
}

export async function quitarNumeroHabilitado(tel: string): Promise<ActionResult> {
  return cambiar((a) => ({ ...a, numeros: a.numeros.filter((x) => x !== tel) }))
}
