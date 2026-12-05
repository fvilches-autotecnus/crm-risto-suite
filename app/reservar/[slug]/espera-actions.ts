'use server'

// Acciones públicas de la lista de espera. Las validaciones (módulo prendido, horario completo, frenos) están en la base.
import { createAdminClient } from '@/lib/supabase/server'
import { ERRORES_ESPERA } from '@/lib/lista-espera'
import { limpiarCampana } from '@/lib/promos'

type Resultado = { ok: true; datos: Record<string, unknown> } | { ok: false; error: string }
const SLUG = /^[a-z0-9-]{2,60}$/

async function rpc(fn: string, p: Record<string, unknown>): Promise<Resultado> {
  const { data, error } = await createAdminClient().rpc(fn, { p })
  if (error) { console.error(`[lista-espera] ${fn}: ${error.message}`); return { ok: false, error: 'No pudimos completar la operación. Probá de nuevo.' } }
  const r = data as { ok?: boolean; error?: string }
  return r.ok === true ? { ok: true, datos: r as Record<string, unknown> } : { ok: false, error: ERRORES_ESPERA[String(r.error)] ?? 'No pudimos completar la operación.' }
}

/** Deja la inscripción pendiente y devuelve el código y el número al que hay que mandarlo: entra a la lista cuando llega ese mensaje. */
export async function anotarListaEspera(slug: string, d: { sede: string; tipo: string; fecha: string; hora: string; ubicacion: string; personas: number; nombre: string; observaciones: string; campana: string }): Promise<{ ok: true; codigo: string; whatsapp: string } | { ok: false; error: string }> {
  if (!SLUG.test(slug)) return { ok: false, error: ERRORES_ESPERA.no_disponible }
  const r = await rpc('web_lista_espera_anotar', {
    negocio: slug, sede: String(d.sede ?? '').slice(0, 40), tipo: String(d.tipo ?? '').slice(0, 40), fecha: String(d.fecha).slice(0, 10), hora: String(d.hora).slice(0, 5),
    ubicacion: String(d.ubicacion ?? '').slice(0, 60), personas: Math.trunc(Number(d.personas)), nombre: String(d.nombre ?? '').slice(0, 80), campana: limpiarCampana(d.campana), observaciones: String(d.observaciones ?? '').slice(0, 400),
  })
  return r.ok ? { ok: true, codigo: String(r.datos.codigo), whatsapp: String(r.datos.whatsapp) } : r
}
