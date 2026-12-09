'use server'

import { revalidatePath } from 'next/cache'
import { getContexto, type Contexto } from '@/lib/context'
import { falloAlcance } from '@/lib/config-tecnica'
import { createAdminClient } from '@/lib/supabase/server'
import { sumarDias } from '@/lib/fechas'
import { leerTurnos, turnosGuardados, type TurnoWeb } from '@/lib/turnos-web'
import { agregarFechaBloqueada, borrarFechaBloqueada } from './actions'
import type { ActionResult } from './actions'

const FECHA = /^\d{4}-\d{2}-\d{2}$/
const MAX_DIAS = 62
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

/** Un turno de un día del calendario, tal como lo resuelve el sitio de reservas (ver public.programacion_calendario). */
export interface TurnoDia { nombre: string; horas: string[]; sin_hora: boolean; especial: boolean; bloqueado: boolean; tipos: string[]; reservas: number; personas: number }
export interface DiaProg { fecha: string; abierto: boolean; turnos: TurnoDia[] }
export interface BloqueoProg { id: string; fecha: string; fecha_hasta: string | null; sin_fin: boolean; hora_desde: string | null; hora_hasta: string | null; motivo: string | null; sucursal_id: string | null }
export interface ShowProg { id: string; titulo: string; fecha: string; hora: string | null; turnos: string[]; visible: boolean }
export interface DatosCalendario {
  dias: DiaProg[]
  /** Turnos que arman el sitio para esa sede (los de la sede si tiene propios; si no, los del negocio). */
  turnos: TurnoWeb[]
  /** De dónde salen los turnos: 'sede' (propios de esa sede) o 'negocio' (compartidos por todas las sedes). */
  origen: 'sede' | 'negocio'
  bloqueos: BloqueoProg[]
  /** Shows del rango (solo si el negocio tiene el módulo Shows). */
  shows: ShowProg[]
  conShows: boolean
}

async function permiso(escribir: boolean): Promise<{ ctx: Contexto; error: string | null }> {
  const ctx = await getContexto()
  if (!ctx.modulosActivos.reservas) return { ctx, error: 'Este negocio no tiene el módulo Reservas' }
  if (!ctx.puedeAdministrar && !(!escribir && ctx.rol === 'encargado')) return { ctx, error: 'Solo dueños y administradores pueden armar la programación' }
  const sinAlcance = falloAlcance(ctx); if (sinAlcance) return { ctx, error: sinAlcance }
  return { ctx, error: null }
}

const sedeValida = (ctx: Contexto, sede: string | null) => !sede || ctx.sedes.some((s) => s.id === sede)

/** De dónde salen los turnos de esa sede: los propios si tiene, y si no los del negocio. */
async function turnosFuente(ctx: Contexto, sede: string | null): Promise<{ turnos: TurnoWeb[]; origen: 'sede' | 'negocio' }> {
  if (sede) {
    const { data } = await ctx.supabase.from('reservas_web_sedes').select('turnos').eq('sucursal_id', sede).eq('negocio_id', ctx.negocio.id).maybeSingle()
    const propios = turnosGuardados(data?.turnos)
    if (propios.length > 0) return { turnos: propios, origen: 'sede' }
  }
  const { data } = await ctx.supabase.from('reservas_web_config').select('turnos').eq('negocio_id', ctx.negocio.id).maybeSingle()
  return { turnos: turnosGuardados(data?.turnos), origen: 'negocio' }
}

async function guardarTurnos(ctx: Contexto, sede: string | null, origen: 'sede' | 'negocio', turnos: TurnoWeb[]): Promise<string | null> {
  const r = leerTurnos(turnos)
  if (!r.ok) return r.error
  const { error } = origen === 'sede' && sede
    ? await ctx.supabase.from('reservas_web_sedes').update({ turnos: r.turnos }).eq('sucursal_id', sede).eq('negocio_id', ctx.negocio.id)
    : await ctx.supabase.from('reservas_web_config').update({ turnos: r.turnos }).eq('negocio_id', ctx.negocio.id)
  if (error) return 'No se pudieron guardar los turnos'
  revalidatePath(`/reservar/${ctx.negocio.slug}`)
  revalidatePath('/programacion')
  return null
}

const rangoValido = (desde: string, hasta: string) => FECHA.test(desde) && FECHA.test(hasta) && desde <= hasta && hasta <= sumarDias(desde, MAX_DIAS - 1)

/** Lo que verá el cliente entre dos fechas (hasta 62 días), turno por turno. */
export async function cargarCalendario(desde: string, hasta: string, sede: string | null): Promise<({ ok: true } & DatosCalendario) | { ok: false; error: string }> {
  const { ctx, error } = await permiso(false); if (error) return fail(error)
  if (!rangoValido(desde, hasta)) return fail(`Elegí un rango de hasta ${MAX_DIAS} días`)
  if (!sedeValida(ctx, sede)) return fail('La sede no es válida')
  const admin = createAdminClient()
  const conShows = !!ctx.modulosActivos.shows
  const [{ data, error: e }, fuente, { data: bq }, { data: sh }] = await Promise.all([
    admin.rpc('programacion_calendario', { p_neg: ctx.negocio.id, p_sede: sede, p_desde: desde, p_hasta: hasta }),
    turnosFuente(ctx, sede),
    ctx.supabase.from('fechas_bloqueadas_reservas').select('id, fecha, fecha_hasta, sin_fin, hora_desde, hora_hasta, motivo, sucursal_id').eq('negocio_id', ctx.negocio.id)
      .lte('fecha', hasta).or(`sin_fin.eq.true,fecha_hasta.gte.${desde},and(fecha_hasta.is.null,fecha.gte.${desde})`).order('fecha'),
    conShows ? ctx.supabase.from('shows').select('id, titulo, fecha, hora, turnos, visible').eq('negocio_id', ctx.negocio.id).gte('fecha', desde).lte('fecha', hasta).order('fecha').order('hora') : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ])
  if (e) return fail('No se pudo armar el calendario')
  const bloqueos = ((bq ?? []) as BloqueoProg[]).filter((b) => !b.sucursal_id || !sede || b.sucursal_id === sede).map((b) => ({ ...b, hora_desde: b.hora_desde?.slice(0, 5) ?? null, hora_hasta: b.hora_hasta?.slice(0, 5) ?? null }))
  const shows: ShowProg[] = (sh ?? []).map((s) => ({ id: s.id as string, titulo: s.titulo as string, fecha: s.fecha as string, hora: (s.hora as string | null)?.slice(0, 5) ?? null, turnos: (s.turnos as string[] | null) ?? [], visible: s.visible as boolean }))
  return { ok: true, dias: (data ?? []) as DiaProg[], turnos: fuente.turnos, origen: fuente.origen, bloqueos, shows, conShows }
}

export interface CambioTurno {
  nombre: string
  /** Días de la semana en que rige durante el período (vacío = todos). */
  dias: number[]
  /** Claves de los tipos de reserva que se ofrecen (vacío = todos). */
  tipos: string[]
}

/**
 * Programa un rango de fechas: para cada turno elegido crea su versión especial (mismo nombre, con "desde" y "hasta") con los días y tipos indicados.
 * Mientras dure el período reemplaza al turno convencional del mismo nombre; pasado, vuelve el convencional solo.
 */
export async function programarRango(input: { desde: string; hasta: string; sede: string | null; cambios: CambioTurno[] }): Promise<ActionResult> {
  const { ctx, error } = await permiso(true); if (error) return fail(error)
  const { desde, hasta, sede } = input
  if (!rangoValido(desde, hasta)) return fail(`Elegí un rango de hasta ${MAX_DIAS} días`)
  if (!sedeValida(ctx, sede)) return fail('La sede no es válida')
  if (!Array.isArray(input.cambios) || input.cambios.length === 0) return fail('Elegí al menos un turno para cambiar')
  const { turnos, origen } = await turnosFuente(ctx, sede)
  if (origen === 'negocio' && sede && !ctx.sinRestriccionSede) return fail('Los turnos de esta sede son los del negocio: solo quien administra todo el negocio puede cambiarlos')
  let actuales = [...turnos]
  const { data: tiposDb } = await ctx.supabase.from('reserva_tipos').select('clave').eq('negocio_id', ctx.negocio.id)
  const claves = new Set((tiposDb ?? []).map((t) => t.clave as string))
  for (const c of input.cambios) {
    const nombre = String(c.nombre ?? '').trim()
    const base = actuales.find((t) => t.nombre.toLowerCase() === nombre.toLowerCase() && !t.desde && !t.hasta)
    if (!base) return fail(`No hay un turno convencional llamado “${nombre}”`)
    const dias = [...new Set((c.dias ?? []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
    const tipos = [...new Set((c.tipos ?? []).map(String).filter((t) => claves.has(t)))]
    // una programación especial anterior del mismo turno que se cruza: la que está adentro del rango se reemplaza; si solo se cruza en parte, hay que quitarla antes
    const cruzadas = actuales.filter((t) => t.nombre.toLowerCase() === nombre.toLowerCase() && (t.desde || t.hasta) && (t.desde ?? '0000-00-00') <= hasta && (t.hasta ?? '9999-99-99') >= desde)
    const afuera = cruzadas.find((t) => !t.desde || !t.hasta || t.desde < desde || t.hasta > hasta)
    if (afuera) return fail(`Ya hay una programación especial de “${base.nombre}” que se cruza con esas fechas (${afuera.desde ?? '…'} a ${afuera.hasta ?? '…'}). Quitala primero o elegí otro rango.`)
    actuales = actuales.filter((t) => !cruzadas.includes(t))
    actuales.splice(actuales.indexOf(base) + 1, 0, { ...base, dias: dias.length > 0 && dias.length < 7 ? dias : null, tipos: tipos.length > 0 ? tipos : null, desde, hasta })   // justo después del convencional: el sitio muestra los turnos en el orden en que están
  }
  const e = await guardarTurnos(ctx, sede, origen, actuales)
  return e ? fail(e) : { ok: true }
}

/** Quita una programación especial (la identifica por nombre y período). */
export async function quitarProgramacion(input: { sede: string | null; nombre: string; desde: string | null; hasta: string | null }): Promise<ActionResult> {
  const { ctx, error } = await permiso(true); if (error) return fail(error)
  if (!sedeValida(ctx, input.sede)) return fail('La sede no es válida')
  const { turnos, origen } = await turnosFuente(ctx, input.sede)
  if (origen === 'negocio' && input.sede && !ctx.sinRestriccionSede) return fail('Los turnos de esta sede son los del negocio: solo quien administra todo el negocio puede cambiarlos')
  const quedan = turnos.filter((t) => !(t.nombre === input.nombre && (t.desde ?? null) === input.desde && (t.hasta ?? null) === input.hasta && (t.desde || t.hasta)))
  if (quedan.length === turnos.length) return fail('Esa programación ya no existe')
  const e = await guardarTurnos(ctx, input.sede, origen, quedan)
  return e ? fail(e) : { ok: true }
}

/**
 * Cierra turnos (o todo el día) en un rango: crea un bloqueo con el horario de esos turnos. Usa los mismos bloqueos que “Bloquear fechas”,
 * así que se pueden ver y quitar desde ahí. Frena reservas NUEVAS; las que ya existen siguen en pie.
 */
export async function cerrarRango(input: { desde: string; hasta: string; sede: string | null; todoElDia: boolean; horas: string[]; motivo: string }): Promise<ActionResult> {
  const { ctx, error } = await permiso(true); if (error) return fail(error)
  if (!rangoValido(input.desde, input.hasta)) return fail(`Elegí un rango de hasta ${MAX_DIAS} días`)
  if (!sedeValida(ctx, input.sede)) return fail('La sede no es válida')
  const fd = new FormData()
  fd.set('fecha', input.desde)
  if (input.hasta !== input.desde) fd.set('fecha_hasta', input.hasta)
  if (input.sede) fd.set('sucursal_id', input.sede)
  fd.set('motivo', String(input.motivo ?? '').slice(0, 120))
  if (!input.todoElDia) {
    const horas = [...new Set((input.horas ?? []).filter((h) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h)))].sort()
    if (horas.length === 0) return fail('Elegí qué turnos cerrar')
    const [h, m] = horas[horas.length - 1].split(':').map(Number), fin = h * 60 + m + 1
    fd.set('hora_desde', horas[0])
    fd.set('hora_hasta', fin >= 24 * 60 ? '23:59' : `${String(Math.floor(fin / 60)).padStart(2, '0')}:${String(fin % 60).padStart(2, '0')}`)
  }
  const r = await agregarFechaBloqueada(null, fd)
  if (r.ok) revalidatePath(`/reservar/${ctx.negocio.slug}`)
  return r
}

/** Reabre: borra un bloqueo del calendario. */
export async function reabrirBloqueo(id: string): Promise<ActionResult> {
  const { ctx, error } = await permiso(true); if (error) return fail(error)
  const r = await borrarFechaBloqueada(id)
  if (r.ok) revalidatePath(`/reservar/${ctx.negocio.slug}`)
  return r
}
