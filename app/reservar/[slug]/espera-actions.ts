'use server'

// Acciones públicas de la lista de espera. Las validaciones (módulo prendido, horario completo, frenos) están en la base.
import { createAdminClient } from '@/lib/supabase/server'
import { ERRORES_ESPERA } from '@/lib/lista-espera'
import { resolverSitio } from '@/lib/sitio-reservas'

type Resultado = { ok: true } | { ok: false; error: string }
const SLUG = /^[a-z0-9-]{2,60}$/

async function rpc(fn: string, p: Record<string, unknown>): Promise<Resultado> {
  const { data, error } = await createAdminClient().rpc(fn, { p })
  if (error) { console.error(`[lista-espera] ${fn}: ${error.message}`); return { ok: false, error: 'No pudimos completar la operación. Probá de nuevo.' } }
  const r = data as { ok?: boolean; error?: string }
  return r.ok === true ? { ok: true } : { ok: false, error: ERRORES_ESPERA[String(r.error)] ?? 'No pudimos completar la operación.' }
}

export async function anotarListaEspera(slug: string, d: { sede: string; tipo: string; fecha: string; hora: string; ubicacion: string; personas: number; nombre: string; telefono: string }): Promise<Resultado> {
  if (!SLUG.test(slug)) return { ok: false, error: ERRORES_ESPERA.no_disponible }
  return rpc('web_lista_espera_anotar', {
    negocio: slug, sede: String(d.sede ?? '').slice(0, 40), tipo: String(d.tipo ?? '').slice(0, 40), fecha: String(d.fecha).slice(0, 10), hora: String(d.hora).slice(0, 5),
    ubicacion: String(d.ubicacion ?? '').slice(0, 60), personas: Math.trunc(Number(d.personas)), nombre: String(d.nombre ?? '').slice(0, 80), telefono: String(d.telefono ?? '').slice(0, 30),
  })
}

export async function responderListaEspera(slug: string, token: string, accion: 'confirmar' | 'rechazar'): Promise<Resultado> {
  const sitio = SLUG.test(slug) ? await resolverSitio(slug) : null
  if (!sitio || !/^[a-f0-9]{32}$/.test(token) || (accion !== 'confirmar' && accion !== 'rechazar')) return { ok: false, error: ERRORES_ESPERA.no_disponible }
  return rpc('web_lista_espera_responder', { negocio: sitio.negocio.slug, token, accion })
}
