'use server'

import { revalidatePath } from 'next/cache'
import { getContexto, type Contexto } from '@/lib/context'
import { falloAlcance } from '@/lib/config-tecnica'
import { createAdminClient } from '@/lib/supabase/server'
import { sumarDias } from '@/lib/fechas'
import { aplicarCambioTurno, leerTurnos, turnosDelDia, turnosGuardados, type TurnoWeb } from '@/lib/turnos-web'
import { agregarFechaBloqueada, borrarFechaBloqueada } from './actions'
import { agregarDiaExtra } from './calendario-actions'
import { recortarBloqueo, tramosConsecutivos } from '@/lib/bloqueos-recorte'
import { MAX_FECHAS_TIPO } from '@/lib/tipos-disponibilidad'
import type { ActionResult } from './actions'

const FECHA = /^\d{4}-\d{2}-\d{2}$/
const MAX_DIAS = 62
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

/** Un turno de un día del calendario, tal como lo resuelve el sitio de reservas (ver public.programacion_calendario). */
export interface TurnoDia { nombre: string; horas: string[]; sin_hora: boolean; especial: boolean; bloqueado: boolean; /** Tipos que se ofrecen en el turno ese día. */ tipos: string[]; /** Tipos que ese día se podrían ofrecer en el turno (activos, rigen ese día y admiten el turno). */ posibles: string[]; /** Tipos activos que el turno admite, rijan o no ese día por su propia regla (se pueden habilitar para esa fecha). */ habilitables: string[]; reservas: number; personas: number }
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
  /** Tipos que hay que sumar a lo que el turno ya ofrece en esas fechas. */
  activar: string[]
  /** Tipos que hay que sacar. */
  quitar: string[]
}

/**
 * Cambia lo que ofrece un turno en un rango de fechas: parte de lo que ya rige esos días (el convencional o una programación especial anterior),
 * suma y saca los tipos pedidos y lo guarda como programación especial con "desde" y "hasta". Mientras dure reemplaza al turno convencional del mismo
 * nombre; pasado el período vuelve el convencional solo. Una programación especial anterior que se cruza se recorta (o se parte en dos) para dejar lugar.
 */
export async function programarRango(input: { desde: string; hasta: string; sede: string | null; cambios: CambioTurno[] }): Promise<ActionResult> {
  const { ctx, error } = await permiso(true); if (error) return fail(error)
  const { desde, hasta, sede } = input
  if (!rangoValido(desde, hasta)) return fail(`Elegí un rango de hasta ${MAX_DIAS} días`)
  if (!sedeValida(ctx, sede)) return fail('La sede no es válida')
  if (!Array.isArray(input.cambios) || input.cambios.length === 0) return fail('No hay nada para cambiar')
  const { turnos, origen } = await turnosFuente(ctx, sede)
  if (origen === 'negocio' && sede && !ctx.sinRestriccionSede) return fail('Los turnos de esta sede son los del negocio: solo quien administra todo el negocio puede cambiarlos')
  const { data: tiposDb } = await ctx.supabase.from('reserva_tipos').select('clave').eq('negocio_id', ctx.negocio.id).eq('activo', true).order('orden')
  const todos = (tiposDb ?? []).map((t) => t.clave as string)
  const claves = new Set(todos)
  let actuales = [...turnos]
  for (const c of input.cambios) {
    const activar = [...new Set((c.activar ?? []).map(String).filter((t) => claves.has(t)))], quitar = [...new Set((c.quitar ?? []).map(String).filter((t) => claves.has(t)))]
    if (activar.length === 0 && quitar.length === 0) continue
    const r = aplicarCambioTurno(actuales, c.nombre, desde, hasta, activar, quitar, todos)
    if (!r.ok) return fail(r.error)
    actuales = r.turnos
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

export interface OpTurno {
  nombre: string
  /** Tipos que hay que sumar a lo que el turno ya ofrece (si hoy no rigen esos días por su propia regla, se habilitan para esas fechas). */
  activar: string[]
  quitar: string[]
  /** Ofrecer el turno en las fechas del rango en que hoy no rige (copia sus horarios y tipos). */
  ofrecer: boolean
  /** Sacarle los bloqueos a este turno en el rango. */
  reabrir: boolean
  /** Cerrar este turno en el rango. */
  cerrar: boolean
}

/** Suma las fechas a los días extra del tipo y se las saca de las excepciones: así el tipo se ofrece esos días aunque su regla no lo incluya. */
async function habilitarTipoEnFechas(ctx: Contexto, sede: string | null, clave: string, fechas: string[]): Promise<string | null> {
  const { data: t } = await ctx.supabase.from('reserva_tipos').select('fechas_extra, fechas_excluidas').eq('negocio_id', ctx.negocio.id).eq('clave', clave).maybeSingle()
  if (!t) return `El tipo “${clave}” ya no existe`
  const unir = (a: unknown, b: string[]) => [...new Set([...(Array.isArray(a) ? (a as string[]) : []), ...b])].sort()
  const restar = (a: unknown, b: string[]) => (Array.isArray(a) ? (a as string[]) : []).filter((x) => !b.includes(x))
  let ov: Record<string, unknown> | null = null
  if (sede) {
    const { data: cs } = await ctx.supabase.from('config_sedes').select('tipos').eq('sucursal_id', sede).eq('negocio_id', ctx.negocio.id).maybeSingle()
    const o = ((cs?.tipos ?? {}) as Record<string, unknown>)[clave]
    if (o && typeof o === 'object') ov = { ...(o as Record<string, unknown>) }
  }
  // cada lista la manda la sede si tiene la suya (clave presente) y, si no, el negocio
  let cambiaNegocio = false, cambiaSede = false
  const negocio = { fechas_extra: (t.fechas_extra ?? []) as string[], fechas_excluidas: (t.fechas_excluidas ?? []) as string[] }
  if (ov && 'fechas_extra' in ov) { ov.fechas_extra = unir(ov.fechas_extra, fechas); cambiaSede = true } else { negocio.fechas_extra = unir(negocio.fechas_extra, fechas); cambiaNegocio = true }
  if (ov && 'fechas_excluidas' in ov) { ov.fechas_excluidas = restar(ov.fechas_excluidas, fechas); cambiaSede = true } else if (negocio.fechas_excluidas.some((f) => fechas.includes(f))) { negocio.fechas_excluidas = restar(negocio.fechas_excluidas, fechas); cambiaNegocio = true }
  if ([negocio.fechas_extra, negocio.fechas_excluidas, ov?.fechas_extra, ov?.fechas_excluidas].some((l) => Array.isArray(l) && l.length > MAX_FECHAS_TIPO)) return `El tipo “${clave}” llegaría a demasiadas fechas sueltas (máximo ${MAX_FECHAS_TIPO}): quitá algunas en Configuración → Tipos de reserva`
  if (cambiaNegocio) { const { error } = await ctx.supabase.from('reserva_tipos').update(negocio).eq('negocio_id', ctx.negocio.id).eq('clave', clave); if (error) return 'No se pudo habilitar el tipo en esas fechas' }
  if (cambiaSede && sede && ov) {
    const { data: cs } = await ctx.supabase.from('config_sedes').select('tipos').eq('sucursal_id', sede).eq('negocio_id', ctx.negocio.id).maybeSingle()
    const { error } = await ctx.supabase.from('config_sedes').update({ tipos: { ...((cs?.tipos ?? {}) as Record<string, unknown>), [clave]: ov } }).eq('sucursal_id', sede).eq('negocio_id', ctx.negocio.id)
    if (error) return 'No se pudo habilitar el tipo en esas fechas para la sede'
  }
  return null
}

/**
 * Aplica de una vez lo que se pidió en el calendario para un rango: abrir días cerrados, ofrecer turnos que hoy no rigen, sumar o sacar tipos
 * (habilitándolos para esas fechas si su propia regla no los incluye), reabrir turnos bloqueados y cerrar turnos o todo el día.
 */
export async function aplicarCambios(input: { desde: string; hasta: string; sede: string | null; abrirDias: boolean; cerrarTodoElDia: boolean; turnos: OpTurno[] }): Promise<ActionResult> {
  const { ctx, error } = await permiso(true); if (error) return fail(error)
  const { desde, hasta, sede } = input
  if (!rangoValido(desde, hasta)) return fail(`Elegí un rango de hasta ${MAX_DIAS} días`)
  if (!sedeValida(ctx, sede)) return fail('La sede no es válida')
  const ops = Array.isArray(input.turnos) ? input.turnos : []
  if (!input.abrirDias && !ops.some((o) => o.activar?.length || o.quitar?.length || o.ofrecer || o.reabrir || o.cerrar)) return fail('No hay nada para cambiar')
  const { data: cal, error: ec } = await createAdminClient().rpc('programacion_calendario', { p_neg: ctx.negocio.id, p_sede: sede, p_desde: desde, p_hasta: hasta })
  if (ec) return fail('No se pudo leer el calendario')
  const dias = (cal ?? []) as DiaProg[]
  const fechas = dias.map((d) => d.fecha)
  const notas: string[] = []

  // 1) abrir los días en que el local no abre
  if (input.abrirDias) {
    for (const d of dias.filter((x) => !x.abierto)) {
      const r = await agregarDiaExtra(sede, d.fecha, 'Abierto desde el calendario')
      if (!r.ok && !/ya está agregado/.test(r.error ?? '')) return fail(r.error ?? 'No se pudo abrir el día')
    }
  }

  // 2) turnos: ofrecer donde no rigen y sumar/sacar tipos
  const turnosEdit = ops.filter((o) => !o.cerrar && (o.ofrecer || o.activar?.length || o.quitar?.length))
  if (turnosEdit.length > 0) {
    const { turnos, origen } = await turnosFuente(ctx, sede)
    if (origen === 'negocio' && sede && !ctx.sinRestriccionSede) return fail('Los turnos de esta sede son los del negocio: solo quien administra todo el negocio puede cambiarlos')
    const { data: tiposDb } = await ctx.supabase.from('reserva_tipos').select('clave').eq('negocio_id', ctx.negocio.id).eq('activo', true).order('orden')
    const todos = (tiposDb ?? []).map((t) => t.clave as string), claves = new Set(todos)
    let actuales = [...turnos]
    const extras = new Map<string, Set<string>>(), pedidoEn = new Map<string, Set<string>>()   // tipo → fechas a habilitar; tipo → turnos que lo pidieron
    for (const op of turnosEdit) {
      const k = op.nombre.trim().toLowerCase()
      const activar = [...new Set((op.activar ?? []).map(String).filter((t) => claves.has(t)))], quitar = [...new Set((op.quitar ?? []).map(String).filter((t) => claves.has(t)))]
      if (op.ofrecer) {
        const sin = fechas.filter((f) => !turnosDelDia(actuales, f).some((t) => t.nombre.toLowerCase() === k))
        const molde = actuales.find((t) => t.nombre.toLowerCase() === k && !t.desde && !t.hasta) ?? actuales.find((t) => t.nombre.toLowerCase() === k)
        if (sin.length > 0) {
          if (!molde) return fail(`No hay un turno llamado “${op.nombre}” para copiar`)
          const dow = [...new Set(sin.map((f) => new Date(f + 'T12:00:00Z').getUTCDay()))].sort()
          let ultimo = -1; actuales.forEach((t, i) => { if (t.nombre.toLowerCase() === k) ultimo = i })
          actuales.splice(ultimo + 1, 0, { ...molde, dias: dow.length < 7 ? dow : null, desde, hasta })
        }
      }
      for (const clave of activar) {
        const fs = dias.filter((d) => d.turnos.some((t) => t.nombre.toLowerCase() === k && t.habilitables.includes(clave) && !t.posibles.includes(clave))).map((d) => d.fecha)
        if (fs.length) extras.set(clave, new Set([...(extras.get(clave) ?? []), ...fs]))
        pedidoEn.set(clave, new Set([...(pedidoEn.get(clave) ?? []), k]))
      }
      if (activar.length || quitar.length) {
        const r = aplicarCambioTurno(actuales, op.nombre, desde, hasta, activar, quitar, todos)
        if (!r.ok) return fail(r.error)
        actuales = r.turnos
      }
    }
    // al habilitar un tipo en una fecha por su día extra, los demás turnos de esa fecha no lo ofrecen (solo el que lo pidió)
    for (const [clave, fs] of extras) for (const [a, b] of tramosConsecutivos([...fs])) {
      const otros = new Map<string, string>()
      for (let f = a; f <= b; f = sumarDias(f, 1)) for (const t of turnosDelDia(actuales, f)) {
        const kk = t.nombre.toLowerCase()
        if (pedidoEn.get(clave)?.has(kk) || otros.has(kk) || !(t.tipos === null || t.tipos.includes(clave))) continue
        if (dias.find((d) => d.fecha === f)?.turnos.some((x) => x.nombre.toLowerCase() === kk && x.habilitables.includes(clave))) otros.set(kk, t.nombre)
      }
      for (const nombre of otros.values()) { const r = aplicarCambioTurno(actuales, nombre, a, b, [], [clave], todos); if (r.ok) actuales = r.turnos }
    }
    const e = await guardarTurnos(ctx, sede, origen, actuales)
    if (e) return fail(e)
    for (const [clave, fs] of extras) { const e2 = await habilitarTipoEnFechas(ctx, sede, clave, [...fs].sort()); if (e2) return fail(e2) }
    if (extras.size) revalidatePath(`/reservar/${ctx.negocio.slug}`)
  }

  // 3) reabrir: se les saca a los bloqueos existentes el pedazo del turno
  for (const op of ops.filter((o) => o.reabrir && !o.cerrar)) {
    const k = op.nombre.trim().toLowerCase()
    const horas = dias.flatMap((d) => d.turnos.filter((t) => t.nombre.toLowerCase() === k)).flatMap((t) => t.horas).sort()
    if (horas.length === 0) continue
    const [h, m] = horas[horas.length - 1].split(':').map(Number), fin = h * 60 + m + 1
    const hDesde = horas[0], hHasta = `${String(Math.floor(fin / 60)).padStart(2, '0')}:${String(fin % 60).padStart(2, '0')}`
    const { data: bqs } = await ctx.supabase.from('fechas_bloqueadas_reservas').select('id, fecha, fecha_hasta, sin_fin, hora_desde, hora_hasta, motivo, mostrar_motivo, sucursal_id, ubicaciones').eq('negocio_id', ctx.negocio.id).lte('fecha', hasta)
    for (const b of bqs ?? []) {
      if (b.sucursal_id && b.sucursal_id !== sede) continue   // bloqueo de otra sede
      const pedazos = recortarBloqueo({ fecha: b.fecha as string, fecha_hasta: (b.fecha_hasta as string | null) ?? null, sin_fin: !!b.sin_fin, hora_desde: (b.hora_desde as string | null)?.slice(0, 5) ?? null, hora_hasta: (b.hora_hasta as string | null)?.slice(0, 5) ?? null }, desde, hasta, hDesde, hHasta)
      if (pedazos === null) continue
      if ((b.ubicaciones as string[] | null)?.length) { notas.push(`Hay un bloqueo de ${(b.ubicaciones as string[]).join(', ')} en esas fechas: no se tocó, quitalo en “Bloqueos en este rango”.`); continue }
      if (!b.sucursal_id && sede) notas.push('Había un bloqueo de todo el negocio: se reabrió para todas las sedes.')
      const ins = pedazos.map((p) => ({ negocio_id: ctx.negocio.id, sucursal_id: b.sucursal_id, ubicaciones: null, fecha: p.fecha, fecha_hasta: p.fecha_hasta, sin_fin: p.sin_fin, hora_desde: p.hora_desde, hora_hasta: p.hora_hasta, motivo: b.motivo, mostrar_motivo: b.mostrar_motivo }))
      if (ins.length > 0) { const { error: ei } = await ctx.supabase.from('fechas_bloqueadas_reservas').insert(ins); if (ei) return fail('No se pudo reabrir el turno') }
      const { error: ed } = await ctx.supabase.from('fechas_bloqueadas_reservas').delete().eq('id', b.id as string).eq('negocio_id', ctx.negocio.id)
      if (ed) return fail('No se pudo reabrir el turno')
    }
    revalidatePath(`/reservar/${ctx.negocio.slug}`)
  }

  // 4) cerrar turnos (o todo el día)
  const aCerrar = ops.filter((o) => o.cerrar)
  if (aCerrar.length > 0 || input.cerrarTodoElDia) {
    const horas = aCerrar.flatMap((o) => dias.flatMap((d) => d.turnos.filter((t) => t.nombre.toLowerCase() === o.nombre.trim().toLowerCase())).flatMap((t) => t.horas))
    const r = await cerrarRango({ desde, hasta, sede, todoElDia: input.cerrarTodoElDia, horas, motivo: '' })
    if (!r.ok) return fail(r.error ?? 'No se pudo cerrar')
    if (r.nota) notas.push(r.nota)
  }
  revalidatePath('/programacion')
  return notas.length > 0 ? { ok: true, nota: [...new Set(notas)].join(' ') } : { ok: true }
}
