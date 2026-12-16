import 'server-only'
import type { Contexto } from '@/lib/context'
import { createAdminClient } from '@/lib/supabase/server'
import { ESTADOS_OCUPAN } from '@/lib/reservas'
import { textoDias } from '@/lib/dias'
import { fechaCorta, type FormatoHora } from '@/lib/fechas'
import { cargarPorTurno } from '@/lib/turnos-servidor'
import { horaDeTurno, textoFranja, type TurnoElegible } from '@/lib/turnos-web'

/** Una regla de aforo: tope de personas para una sede / ubicación / franja horaria (null = todas / todo el día). */
export interface ReglaAforo {
  id: string | null            // null = tope "total por día" del negocio o de la sede (no es una fila de `aforos`)
  etiqueta: string
  sucursal_id: string | null
  ubicacion: string | null
  hora_desde: string | null    // 'HH:MM:SS'
  hora_hasta: string | null
  maximo: number
  dias_semana?: number[] | null    // solo esos días de la semana (0 = domingo … 6 = sábado); null = todos
  fecha_desde?: string | null      // solo ese rango de fechas; null = siempre
  fecha_hasta?: string | null
  incluye_hasta?: boolean          // la hora final también entra en la franja (una regla 20:00–21:30 cubre las reservas de las 21:30); por defecto no
}
/** `usado` = todo lo que ocupa lugar (cuenta para el tope); `confirmado` = la parte que ya está confirmada (el resto son reservas por confirmar). */
export interface UsoAforo extends ReglaAforo { usado: number; confirmado: number }

const hms = (h: string) => (h.length === 5 ? h + ':00' : h)

/** Turno de una regla: su franja horaria ("20:30–21:00", o el nombre del turno en negocios sin horarios) o "Todo el día". Sirve para agrupar el aforo del dashboard. */
export const turnoRegla = (r: Pick<ReglaAforo, 'hora_desde' | 'hora_hasta' | 'incluye_hasta'>, porTurno?: TurnoElegible[] | null, formato: FormatoHora = '24'): string => textoFranja(porTurno, r.hora_desde, r.hora_hasta, r.incluye_hasta === true, formato) ?? 'Todo el día'

/** Con `conHora = false` devuelve solo el "dónde" (sede, ubicación, días, fechas), sin la franja: para mostrarla aparte, como título del turno. */
export function etiquetaRegla(r: Pick<ReglaAforo, 'sucursal_id' | 'ubicacion' | 'hora_desde' | 'hora_hasta' | 'dias_semana' | 'fecha_desde' | 'fecha_hasta' | 'incluye_hasta'>, nombreSede: (id: string) => string, conHora = true, porTurno?: TurnoElegible[] | null): string {
  const partes: string[] = []
  if (r.sucursal_id) partes.push(nombreSede(r.sucursal_id))
  if (r.ubicacion) partes.push(r.ubicacion)
  const dias = textoDias(r.dias_semana); if (dias) partes.push(dias)
  if (r.fecha_desde && r.fecha_hasta) partes.push(r.fecha_desde === r.fecha_hasta ? fechaCorta(r.fecha_desde) : `${fechaCorta(r.fecha_desde)} al ${fechaCorta(r.fecha_hasta)}`)
  if (!conHora) return partes.length ? partes.join(' · ') : 'Total'
  partes.push(textoFranja(porTurno, r.hora_desde, r.hora_hasta, r.incluye_hasta === true) ?? 'todo el día')
  return partes.length === 1 && !r.sucursal_id && !r.ubicacion && !r.hora_desde ? 'Total del día' : partes.join(' · ')
}

/** Reglas del negocio: las cargadas en `aforos` + los topes totales (negocio y sede) que ya existían. */
export async function cargarReglas(ctx: Contexto): Promise<ReglaAforo[]> {
  const nombre = (id: string) => ctx.sedesTodas.find((x) => x.id === id)?.nombre ?? '—'
  const { data } = await createAdminClient().from('aforos').select('id, sucursal_id, ubicacion, hora_desde, hora_hasta, maximo, dias_semana, fecha_desde, fecha_hasta, incluye_hasta').eq('negocio_id', ctx.negocio.id).order('creado_en')
  const porTurno = await cargarPorTurno(ctx.supabase, ctx.negocio.id)
  const reglas: ReglaAforo[] = (data ?? []).map((r) => ({ ...r, etiqueta: etiquetaRegla(r, nombre, true, porTurno) }))
  if (ctx.negocio.aforo_maximo_reservas) reglas.unshift({ id: null, etiqueta: 'Total del día', sucursal_id: null, ubicacion: null, hora_desde: null, hora_hasta: null, maximo: ctx.negocio.aforo_maximo_reservas })
  for (const s of ctx.sedesTodas) if (s.aforo_maximo_reservas) reglas.push({ id: null, etiqueta: `Total del día · ${s.nombre}`, sucursal_id: s.id, ubicacion: null, hora_desde: null, hora_hasta: null, maximo: s.aforo_maximo_reservas })
  return reglas
}

export interface DatosReserva { sucursal_id: string | null; ubicacion: string | null; hora: string | null }

/** ¿La regla rige ese día? (algunas son solo de ciertos días de la semana o de un rango de fechas). */
export function vigente(r: ReglaAforo, fecha: string): boolean {
  if (r.fecha_desde && r.fecha_hasta && (fecha < r.fecha_desde || fecha > r.fecha_hasta)) return false
  if (r.dias_semana && r.dias_semana.length > 0) {
    const [y, m, d] = fecha.split('-').map(Number)
    if (!r.dias_semana.map(Number).includes(new Date(Date.UTC(y, m - 1, d)).getUTCDay())) return false
  }
  return true
}

export function aplica(r: ReglaAforo, d: DatosReserva): boolean {
  if (r.sucursal_id && r.sucursal_id !== d.sucursal_id) return false
  if (r.ubicacion && r.ubicacion !== d.ubicacion) return false
  if (r.hora_desde && r.hora_hasta) {
    if (!d.hora) return false                       // "a coordinar": todavía no ocupa ninguna franja
    const h = hms(d.hora)
    if (!(h >= r.hora_desde && (h < r.hora_hasta || (r.incluye_hasta === true && h === r.hora_hasta)))) return false
  }
  return true
}

/** Personas ya reservadas (nueva o confirmada) ese día, por regla. Se lee con service_role: son solo totales y deben ser reales aunque el usuario vea una sola sede. */
export async function usoPorRegla(ctx: Contexto, fecha: string, reglas: ReglaAforo[], excluirReservaId?: string): Promise<UsoAforo[]> {
  const { data } = await createAdminClient()
    .from('reservas')
    .select('id, estado, sucursal_id, ubicacion, hora, cantidad_personas, turno_origen:datos_origen->>turno')
    .eq('negocio_id', ctx.negocio.id).eq('fecha', fecha).is('eliminado_en', null).in('estado', ESTADOS_OCUPAN)
  // negocios sin horarios: las importadas no traen hora, pero sí el turno; sin esto no sumarían en ninguna franja
  const porTurno = await cargarPorTurno(ctx.supabase, ctx.negocio.id)
  const filas = (data ?? []).filter((r) => r.id !== excluirReservaId).map((r) => ({ ...r, hora: horaDeTurno(porTurno, r) }))
  reglas = reglas.filter((g) => vigente(g, fecha))
  const suma = (l: typeof filas) => l.reduce((s, r) => s + (r.cantidad_personas ?? 0), 0)
  return reglas.map((g) => { const f = filas.filter((r) => aplica(g, r)); return { ...g, usado: suma(f), confirmado: suma(f.filter((r) => r.estado === 'confirmada')) } })
}

/**
 * Personas del día por turno (la misma franja con que el dashboard agrupa el aforo), sumando todas las ubicaciones.
 * Cuenta lo mismo que el aforo (nueva, confirmada, etc.); con `sedeId` solo esa sede. La clave es el título del turno ("Todo el día" incluido).
 */
export async function personasPorTurno(ctx: Contexto, fecha: string, reglas: ReglaAforo[], sedeId?: string | null): Promise<Record<string, { total: number; confirmadas: number }>> {
  let q = createAdminClient()
    .from('reservas')
    .select('estado, sucursal_id, ubicacion, hora, cantidad_personas, turno_origen:datos_origen->>turno')
    .eq('negocio_id', ctx.negocio.id).eq('fecha', fecha).is('eliminado_en', null).in('estado', ESTADOS_OCUPAN)
  if (sedeId) q = q.eq('sucursal_id', sedeId)
  const { data } = await q
  const porTurno = await cargarPorTurno(ctx.supabase, ctx.negocio.id)
  const filas = (data ?? []).map((r) => ({ ...r, hora: horaDeTurno(porTurno, r) }))
  const totales: Record<string, { total: number; confirmadas: number }> = {}
  for (const g of reglas.filter((x) => vigente(x, fecha))) {
    const turno = turnoRegla(g, porTurno)
    if (turno in totales) continue
    const franja = { ...g, sucursal_id: null, ubicacion: null }   // el total del turno no distingue sede ni ubicación
    const del = filas.filter((r) => aplica(franja, r)), suma = (l: typeof del) => l.reduce((s, r) => s + (r.cantidad_personas ?? 0), 0)
    totales[turno] = { total: suma(del), confirmadas: suma(del.filter((r) => r.estado === 'confirmada')) }
  }
  return totales
}

export interface ChequeoAforo { etiqueta: string; usado: number; maximo: number; despues: number; excede: boolean }

/** Cómo quedarían las reglas que le corresponden a una reserva nueva (o editada) de `personas` personas. */
export async function chequearReserva(ctx: Contexto, datos: DatosReserva & { fecha: string; personas: number; excluirId?: string }): Promise<ChequeoAforo[]> {
  const reglas = (await cargarReglas(ctx)).filter((g) => aplica(g, datos))
  if (!reglas.length) return []
  const uso = await usoPorRegla(ctx, datos.fecha, reglas, datos.excluirId)
  return uso.map((u) => ({ etiqueta: u.etiqueta, usado: u.usado, maximo: u.maximo, despues: u.usado + datos.personas, excede: u.usado + datos.personas > u.maximo }))
}
