'use server'

import { revalidatePath } from 'next/cache'
import { getContexto } from '@/lib/context'
import { createAdminClient } from '@/lib/supabase/server'
import { UUID } from '@/lib/validar'
import { limpiarCampana } from '@/lib/promos'
import { ERRORES_ESPERA, type ConfigEspera, type Franja } from '@/lib/lista-espera'

export type Resultado = { ok: true } | { ok: false; error: string }
export type ResultadoAviso = { ok: true; nombre: string; telefono: string; fecha: string; hora: string; personas: number; token: string; vence: string; local: string; slug: string } | { ok: false; error: string }
const fail = (error: string) => ({ ok: false as const, error })

async function permiso() {
  const ctx = await getContexto()
  if (!ctx.modulosActivos.lista_espera) return { ctx, error: 'Este negocio no tiene el módulo Lista de espera' }
  if (!ctx.puedeEscribir) return { ctx, error: 'Tu usuario es de solo lectura' }
  return { ctx, error: null as string | null }
}
const refrescar = () => revalidatePath('/lista-espera')

/** La entrada, solo si es del negocio activo y de una sede que el usuario puede ver. */
async function entrada(id: string) {
  const { ctx, error } = await permiso()
  if (error) return { ctx, error, w: null }
  if (!UUID.test(id)) return { ctx, error: 'No encontramos esa anotación', w: null }
  const { data: w } = await ctx.supabase.from('lista_espera').select('id, estado, token, sucursal_id').eq('id', id).eq('negocio_id', ctx.negocio.id).maybeSingle()
  if (!w || (!ctx.sinRestriccionSede && !ctx.sedes.some((s) => s.id === w.sucursal_id))) return { ctx, error: 'No encontramos esa anotación', w: null }
  return { ctx, error: null, w: w as { id: string; estado: string; token: string | null; sucursal_id: string | null } }
}

/** Retiene el lugar y devuelve los datos para mandar el WhatsApp. */
export async function avisarEspera(id: string): Promise<ResultadoAviso> {
  const { ctx, error } = await entrada(id); if (error) return fail(error)
  const { data, error: e } = await createAdminClient().rpc('lista_espera_avisar', { p: { negocio_id: ctx.negocio.id, id } })
  if (e) { console.error('[lista-espera] avisar:', e.message); return fail('No pudimos retener el lugar. Probá de nuevo.') }
  const r = data as Record<string, unknown>
  refrescar()
  if (r.ok !== true) return fail(ERRORES_ESPERA[String(r.error)] ?? 'No pudimos retener el lugar.')
  return { ok: true, nombre: String(r.nombre), telefono: String(r.telefono), fecha: String(r.fecha), hora: String(r.hora), personas: Number(r.personas), token: String(r.token), vence: String(r.vence), local: String(r.local), slug: String(r.negocio) }
}

export async function cambiarEspera(id: string, accion: 'quitar' | 'liberar' | 'confirmar'): Promise<Resultado> {
  const { ctx, error, w } = await entrada(id); if (error || !w) return fail(error ?? 'No encontramos esa anotación')
  const admin = createAdminClient()
  if (accion === 'confirmar') {
    const { data, error: e } = await admin.rpc('web_lista_espera_responder', { p: { negocio: ctx.negocio.slug, token: w.token, accion: 'confirmar' } })
    refrescar(); revalidatePath('/reservas')
    const r = data as { ok?: boolean; error?: string } | null
    if (e || r?.ok !== true) return fail(ERRORES_ESPERA[String(r?.error)] ?? 'No pudimos registrar la reserva.')
    return { ok: true }
  }
  const nuevo = accion === 'liberar' ? { estado: 'vencida', nota: 'liberado por el equipo' } : { estado: 'quitada' }
  const desde = accion === 'liberar' ? ['avisada'] : ['esperando', 'avisada']
  const { error: e } = await admin.from('lista_espera').update(nuevo).eq('id', id).eq('negocio_id', ctx.negocio.id).in('estado', desde)
  refrescar()
  return e ? fail('No pudimos guardar el cambio.') : { ok: true }
}

export async function agregarEspera(d: { fecha: string; hora: string; personas: number; ubicacion: string; nombre: string; telefono: string; observaciones: string }): Promise<Resultado> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  if (ctx.sedes.length > 0 && !ctx.sede) return fail('Elegí una sede arriba para anotar a alguien.')
  const { data, error: e } = await createAdminClient().rpc('lista_espera_agregar', { p: { negocio_id: ctx.negocio.id, sede: ctx.sede?.id ?? '', fecha: d.fecha, hora: d.hora, personas: Math.trunc(Number(d.personas)), ubicacion: d.ubicacion, nombre: String(d.nombre).slice(0, 80), telefono: String(d.telefono).replace(/\D/g, '').slice(0, 20), observaciones: String(d.observaciones ?? '').slice(0, 400) } })
  refrescar()
  const r = data as { ok?: boolean; error?: string } | null
  if (e || r?.ok !== true) return fail(ERRORES_ESPERA[String(r?.error)] ?? 'No pudimos anotar a la persona.')
  return { ok: true }
}

export async function guardarConfigEspera(c: Omit<ConfigEspera, 'envio' | 'ventanas'> & { ventanas: Record<string, string> }): Promise<Resultado> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  if (!ctx.puedeAdministrar) return fail('Solo dueños y administradores pueden cambiar la configuración')
  const HORA = /^([01]\d|2[0-3]):[0-5]\d$/
  const ventanas: Record<string, Franja[]> = {}
  for (let d = 0; d <= 6; d++) {
    const texto = String(c.ventanas[String(d)] ?? '')
    const franjas = texto.split(',').map((x) => x.trim()).filter(Boolean).map((x) => x.split('-').map((y) => y.trim()) as Franja)
    if (franjas.length > 4 || franjas.some((f) => f.length !== 2 || !HORA.test(f[0]) || !HORA.test(f[1]) || f[0] >= f[1])) return fail(`Revisá las franjas “${texto}”: van como 09:00-11:00, 14:00-17:00`)
    ventanas[String(d)] = franjas
  }
  const desde = String(c.dia_desde).slice(0, 5), hasta = String(c.dia_hasta).slice(0, 5)
  if (!HORA.test(desde) || !HORA.test(hasta) || desde >= hasta) return fail('Revisá el horario del día (desde y hasta)')
  const entre = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max
  const horas = Number(c.horas_urgente), venc = Number(c.vencimiento_min), urg = Number(c.vencimiento_urgente_min)
  if (!entre(horas, 0, 168) || !entre(venc, 5, 2880) || !entre(urg, 5, 1440)) return fail('Revisá las horas y los minutos')
  const whatsapp = String(c.whatsapp ?? '').replace(/\D/g, '')
  if (whatsapp && (whatsapp.length < 10 || whatsapp.length > 15)) return fail('Revisá el WhatsApp: va con código de país y área, por ejemplo 5493415551234')
  const origen = limpiarCampana(String(c.origen ?? '').trim().replace(/\s+/g, '-')) || 'lista-espera'
  const { error: e } = await createAdminClient().from('lista_espera_config').upsert({ negocio_id: ctx.negocio.id, whatsapp: whatsapp || null, origen, ventanas, dia_desde: desde, dia_hasta: hasta, horas_urgente: horas, vencimiento_min: venc, vencimiento_urgente_min: urg, actualizado_en: new Date().toISOString() }, { onConflict: 'negocio_id' })
  refrescar()
  return e ? fail('No pudimos guardar la configuración.') : { ok: true }
}
