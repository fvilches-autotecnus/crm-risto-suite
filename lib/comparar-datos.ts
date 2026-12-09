import 'server-only'
import { SLUG_DEMO } from '@/lib/demo'
import type { getContexto, Negocio, Sede } from '@/lib/context'
import { sumarDias } from '@/lib/fechas'
import { cargarPedidos, cargarReservas, diasEntre } from '@/lib/metricas-datos'
import { resolverModulos } from '@/lib/modulos'

// Comparación de métricas entre negocios o entre sedes (solo superadmin). Usa los mismos cálculos que la pantalla Métricas,
// para que el número de cada negocio o sede sea el mismo que se ve al entrar a él.

type Ctx = Awaited<ReturnType<typeof getContexto>>
export type Vista = 'negocios' | 'sedes'
export type Seccion = 'reservas' | 'pedidos'

/** Lo que se compara: un negocio entero o una sede de un negocio. */
export interface Entidad { id: string; nombre: string; negocio: Negocio; sede: Sede | null }

/** Una medida es `n` (cantidad o importe) o, si es un promedio o un porcentaje, `n / d`. Así el total se calcula bien. */
export interface Valor { n: number; d?: number }
export type Formato = 'numero' | 'dinero' | 'decimal' | 'porcentaje'
export interface Medida { clave: string; titulo: string; corto: string; formato: Formato; variacion?: boolean; serie?: boolean }

export const MEDIDAS: Record<Seccion, Medida[]> = {
  reservas: [
    { clave: 'reservas', titulo: 'Reservas', corto: 'Reservas', formato: 'numero', variacion: true, serie: true },
    { clave: 'personas', titulo: 'Personas', corto: 'Personas', formato: 'numero', variacion: true, serie: true },
    { clave: 'promedio', titulo: 'Personas por reserva', corto: 'Prom. personas', formato: 'decimal' },
    { clave: 'canceladas', titulo: '% de reservas canceladas', corto: 'Canceladas', formato: 'porcentaje' },
    { clave: 'noshow', titulo: '% de no-show', corto: 'No-show', formato: 'porcentaje' },
    { clave: 'recurrentes', titulo: '% de clientes recurrentes', corto: 'Recurrentes', formato: 'porcentaje' },
  ],
  pedidos: [
    { clave: 'pedidos', titulo: 'Pedidos', corto: 'Pedidos', formato: 'numero', variacion: true, serie: true },
    { clave: 'ventas', titulo: 'Ventas', corto: 'Ventas', formato: 'dinero', variacion: true, serie: true },
    { clave: 'ticket', titulo: 'Ticket promedio', corto: 'Ticket prom.', formato: 'dinero' },
    { clave: 'canceladas', titulo: '% de pedidos cancelados', corto: 'Cancelados', formato: 'porcentaje' },
    { clave: 'recurrentes', titulo: '% de clientes recurrentes', corto: 'Recurrentes', formato: 'porcentaje' },
  ],
}

export const calcular = (v: Valor | undefined, f: Formato): number | null => {
  if (!v) return null
  if (v.d === undefined) return v.n
  if (!v.d) return null
  const x = v.n / v.d
  return f === 'porcentaje' ? Math.round(x * 1000) / 10 : f === 'dinero' ? Math.round(x) : Math.round(x * 10) / 10
}

export const sumar = (lista: (Valor | undefined)[]): Valor => lista.reduce<Valor>((s, v) => (v ? { n: s.n + v.n, ...(v.d !== undefined ? { d: (s.d ?? 0) + v.d } : {}) } : s), { n: 0 })

export interface Fila {
  entidad: Entidad
  valores: Record<string, Valor>
  /** Mismo número de días inmediatamente anterior, solo para las medidas con variación. */
  anterior: Record<string, number>
  series: Record<string, { fecha: string; valor: number }[]>
}

/** Negocios o sedes que tienen sentido comparar para la sección elegida. */
export async function cargarEntidades(ctx: Ctx, vista: Vista, seccion: Seccion): Promise<Entidad[]> {
  const conModulo = ctx.negocios.filter((n) => n.slug !== SLUG_DEMO && resolverModulos(n.modulos as Record<string, unknown>)[seccion])   // el negocio de la demo (/demo) no entra en las comparaciones
  if (vista === 'negocios') return conModulo.map((n) => ({ id: n.id, nombre: n.nombre, negocio: n, sede: null }))
  const { data } = await ctx.supabase.from('sucursales').select('id, negocio_id, nombre, activa').eq('activa', true).in('negocio_id', conModulo.map((n) => n.id)).order('orden').order('nombre')
  const sedes = (data ?? []) as (Sede & { negocio_id: string })[]
  return conModulo.flatMap((n) => sedes.filter((s) => s.negocio_id === n.id).map((s) => ({ id: s.id, nombre: `${n.nombre} · ${s.nombre}`, negocio: n, sede: s })))
}

const periodoAnterior = (desde: string, hasta: string) => ({ desde: sumarDias(desde, -diasEntre(desde, hasta)), hasta: sumarDias(desde, -1) })

async function filaReservas(ctx: Ctx, e: Entidad, desde: string, hasta: string): Promise<Fila> {
  const propio: Ctx = { ...ctx, negocio: e.negocio, sede: e.sede }
  const ant = periodoAnterior(desde, hasta)
  let q = ctx.supabase.from('reservas').select('cantidad_personas, estado').eq('negocio_id', e.negocio.id).is('eliminado_en', null).gte('fecha', ant.desde).lte('fecha', ant.hasta)
  if (e.sede) q = q.eq('sucursal_id', e.sede.id)
  const [m, { data: prev }] = await Promise.all([cargarReservas(propio, desde, hasta), q.limit(20000)])
  const antes = ((prev ?? []) as { cantidad_personas: number | null; estado: string }[]).filter((r) => r.estado !== 'cancelada')
  const noShow = m.porEstado.find((x) => x.estado === 'no_show')?.valor ?? 0
  return {
    entidad: e,
    valores: {
      reservas: { n: m.total },
      personas: { n: m.personas.total },
      promedio: { n: m.personas.total, d: m.total - m.personas.sinDato },
      canceladas: { n: m.canceladas, d: m.total + m.canceladas },
      noshow: { n: noShow, d: m.total },
      recurrentes: { n: m.recurrentes, d: m.recurrentes + m.nuevos },
    },
    anterior: { reservas: antes.length, personas: antes.reduce((s, r) => s + Math.max(0, r.cantidad_personas ?? 0), 0) },
    series: { reservas: m.porDia, personas: m.personas.porDia },
  }
}

async function filaPedidos(ctx: Ctx, e: Entidad, desde: string, hasta: string): Promise<Fila> {
  const propio: Ctx = { ...ctx, negocio: e.negocio, sede: null }
  const ant = periodoAnterior(desde, hasta)
  const [{ m }, { m: antes }] = await Promise.all([cargarPedidos(propio, desde, hasta), cargarPedidos(propio, ant.desde, ant.hasta)])
  return {
    entidad: e,
    valores: {
      pedidos: { n: m.total },
      ventas: { n: m.ventas },
      ticket: { n: m.ventas, d: m.total },
      canceladas: { n: m.cancelados, d: m.total + m.cancelados },
      recurrentes: { n: m.recurrentes, d: m.recurrentes + m.nuevos },
    },
    anterior: { pedidos: antes.total, ventas: antes.ventas },
    series: { pedidos: m.porDia, ventas: m.ventasPorDia },
  }
}

export function cargarFilas(ctx: Ctx, entidades: Entidad[], seccion: Seccion, desde: string, hasta: string): Promise<Fila[]> {
  return Promise.all(entidades.map((e) => (seccion === 'pedidos' ? filaPedidos(ctx, e, desde, hasta) : filaReservas(ctx, e, desde, hasta))))
}
