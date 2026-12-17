import { fechaLarga, inicioSemana, sumarDias } from '@/lib/fechas'
import type { EstadoReserva } from '@/lib/reservas'

export interface FilaReserva {
  cliente_id: string | null
  fecha: string          // 'YYYY-MM-DD'
  hora: string | null    // 'HH:MM:SS'
  turno?: string | null  // en negocios sin horarios se cuenta el turno en lugar de la hora
  turno_origen?: string | null
  cantidad_personas: number | null
  estado: EstadoReserva
  sucursal_id: string | null
  tipo_reserva?: string | null
  campana?: string | null   // código del enlace por el que entró (?c=…)
}

/** Lo que aporta cada tipo de reserva al período (sin contar canceladas): reservas y personas, y de ellas las confirmadas. */
export interface PorTipo { tipo: string; reservas: number; personas: number; reservasConfirmadas: number; personasConfirmadas: number }

/** Lo mismo que las reservas, pero sumando la cantidad de personas de cada reserva (una reserva de 50 pesa 50, no 1). */
export interface MetricasPersonas {
  total: number                       // personas del período, sin contar las de reservas canceladas
  sinDato: number                     // reservas sin cantidad de personas cargada (cuentan 0)
  porDia: { fecha: string; valor: number }[]
  porDiaSemana: { etiqueta: string; valor: number }[]
  porEstado: { estado: string; valor: number }[]             // incluye canceladas, para ver cuántas personas se cayeron
  porSede: { sucursal_id: string | null; valor: number }[]
}

/** Lo que entró por cada enlace (codigo '' = sin enlace), sin contar canceladas. */
export interface PorFuente { codigo: string; reservas: number; personas: number; reservasConfirmadas: number; personasConfirmadas: number }

export interface Metricas {
  porTipo: PorTipo[]
  porFuente: PorFuente[]
  personas: MetricasPersonas
  total: number                       // reservas del período, sin contar canceladas
  canceladas: number
  promPersonas: number
  horarioTop: string | null
  /** El negocio trabaja sin horarios: horarioTop y porHorario son turnos. */
  porTurno?: boolean
  porDia: { fecha: string; valor: number }[]                 // un punto por día del período (con ceros)
  porDiaSemana: { etiqueta: string; valor: number }[]        // lun..dom
  porHorario: { etiqueta: string; valor: number }[]          // top 6
  porEstado: { estado: string; valor: number }[]
  porSede: { sucursal_id: string | null; valor: number }[]
  recurrentes: number
  nuevos: number
  pctRecurrentes: number
  topRecurrentes: { cliente_id: string; reservas: number; ultima: string }[]
}

const SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

/** Métricas del período [hoy-dias+1, hoy] a partir de las reservas del período y de los clientes que ya reservaron antes. */
export function calcularMetricas(periodo: FilaReserva[], previos: Set<string>, dias: number, hoy: string): Metricas {
  const desde = sumarDias(hoy, -(dias - 1))
  const validas = periodo.filter((r) => r.estado !== 'cancelada')

  const porDiaMap = new Map<string, number>()
  for (let i = 0; i < dias; i++) porDiaMap.set(sumarDias(desde, i), 0)
  const semana = new Array(7).fill(0)
  const horas = new Map<string, number>()
  const sedes = new Map<string | null, number>()
  let personas = 0, conPersonas = 0
  // mismo recorrido, pero sumando personas en vez de reservas
  const pDiaMap = new Map<string, number>(porDiaMap)
  const pSemana = new Array(7).fill(0)
  const pSedes = new Map<string | null, number>()
  let sinDato = 0
  const tipos = new Map<string, PorTipo>()
  const fuentes = new Map<string, PorFuente>()

  for (const r of validas) {
    const p = r.cantidad_personas && r.cantidad_personas > 0 ? r.cantidad_personas : 0
    const tk = r.tipo_reserva || 'sin_tipo'
    const tt = tipos.get(tk) ?? { tipo: tk, reservas: 0, personas: 0, reservasConfirmadas: 0, personasConfirmadas: 0 }
    tt.reservas++; tt.personas += p
    if (r.estado === 'confirmada') { tt.reservasConfirmadas++; tt.personasConfirmadas += p }
    tipos.set(tk, tt)
    const fk = r.campana || ''
    const ff = fuentes.get(fk) ?? { codigo: fk, reservas: 0, personas: 0, reservasConfirmadas: 0, personasConfirmadas: 0 }
    ff.reservas++; ff.personas += p
    if (r.estado === 'confirmada') { ff.reservasConfirmadas++; ff.personasConfirmadas += p }
    fuentes.set(fk, ff)
    if (!p) sinDato++
    porDiaMap.set(r.fecha, (porDiaMap.get(r.fecha) ?? 0) + 1)
    pDiaMap.set(r.fecha, (pDiaMap.get(r.fecha) ?? 0) + p)
    const [y, m, d] = r.fecha.split('-').map(Number)
    const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7
    semana[dow]++
    pSemana[dow] += p
    const h = r.turno ?? r.hora?.slice(0, 5)
    if (h) horas.set(h, (horas.get(h) ?? 0) + 1)
    sedes.set(r.sucursal_id, (sedes.get(r.sucursal_id) ?? 0) + 1)
    pSedes.set(r.sucursal_id, (pSedes.get(r.sucursal_id) ?? 0) + p)
    if (p) { personas += p; conPersonas++ }
  }

  const top6 = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 6).map(([etiqueta, valor]) => ({ etiqueta, valor }))
  const porHorario = top6(horas)
  const estados = new Map<string, number>()
  const pEstados = new Map<string, number>()
  for (const r of periodo) {
    estados.set(r.estado, (estados.get(r.estado) ?? 0) + 1)
    pEstados.set(r.estado, (pEstados.get(r.estado) ?? 0) + (r.cantidad_personas && r.cantidad_personas > 0 ? r.cantidad_personas : 0))
  }
  const ordenar = <K,>(m: Map<K, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])

  // Clientes: recurrente = reservó 2 o más veces en el período, o ya había reservado antes del período.
  const porCliente = new Map<string, { n: number; ultima: string }>()
  for (const r of validas) {
    if (!r.cliente_id) continue
    const x = porCliente.get(r.cliente_id) ?? { n: 0, ultima: r.fecha }
    x.n++
    if (r.fecha > x.ultima) x.ultima = r.fecha
    porCliente.set(r.cliente_id, x)
  }
  const recurrentesLista = [...porCliente.entries()].filter(([id, x]) => x.n >= 2 || previos.has(id))
  const recurrentes = recurrentesLista.length
  const nuevos = porCliente.size - recurrentes

  return {
    porFuente: [...fuentes.values()],
    porTipo: [...tipos.values()].sort((a, b) => b.personas - a.personas || b.reservas - a.reservas || a.tipo.localeCompare(b.tipo)),
    personas: {
      total: personas,
      sinDato,
      porDia: [...pDiaMap.entries()].map(([fecha, valor]) => ({ fecha, valor })),
      porDiaSemana: SEMANA.map((etiqueta, i) => ({ etiqueta, valor: pSemana[i] })),
      porEstado: ordenar(pEstados).map(([estado, valor]) => ({ estado, valor })),
      porSede: ordenar(pSedes).map(([sucursal_id, valor]) => ({ sucursal_id, valor })),
    },
    total: validas.length,
    canceladas: estados.get('cancelada') ?? 0,
    promPersonas: conPersonas ? Math.round((personas / conPersonas) * 10) / 10 : 0,
    horarioTop: porHorario[0]?.etiqueta ?? null,
    porDia: [...porDiaMap.entries()].map(([fecha, valor]) => ({ fecha, valor })),
    porDiaSemana: SEMANA.map((etiqueta, i) => ({ etiqueta, valor: semana[i] })),
    porHorario,
    porEstado: [...estados.entries()].map(([estado, valor]) => ({ estado, valor })).sort((a, b) => b.valor - a.valor),
    porSede: [...sedes.entries()].map(([sucursal_id, valor]) => ({ sucursal_id, valor })).sort((a, b) => b.valor - a.valor),
    recurrentes,
    nuevos,
    pctRecurrentes: porCliente.size ? Math.round((recurrentes / porCliente.size) * 1000) / 10 : 0,
    topRecurrentes: recurrentesLista.map(([cliente_id, x]) => ({ cliente_id, reservas: x.n, ultima: x.ultima })).sort((a, b) => b.reservas - a.reservas || b.ultima.localeCompare(a.ultima)).slice(0, 10),
  }
}

// ---------------------------------------------------------------------------
// Serie de evolución agrupada (día / semana / mes)
// ---------------------------------------------------------------------------
export type Agrupacion = 'dia' | 'semana' | 'mes'
export interface PuntoSerie { x: string; valor: number; etiqueta: string; titulo: string }

/** Con períodos largos, un punto por día es ruido: se agrupa para que se vea la tendencia. */
export const agrupacionAuto = (dias: number): Agrupacion => (dias <= 31 ? 'dia' : 'semana')

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const dm = (f: string) => `${f.slice(8, 10)}-${f.slice(5, 7)}`

export function serieEvolucion(porDia: { fecha: string; valor: number }[], modo: Agrupacion): PuntoSerie[] {
  if (!porDia.length) return []
  const desde = porDia[0].fecha, hasta = porDia[porDia.length - 1].fecha
  const cubetas = new Map<string, { inicio: string; fin: string; valor: number }>()
  for (const d of porDia) {
    const clave = modo === 'dia' ? d.fecha : modo === 'semana' ? inicioSemana(d.fecha) : d.fecha.slice(0, 7)
    const c = cubetas.get(clave) ?? { inicio: d.fecha, fin: d.fecha, valor: 0 }
    c.valor += d.valor
    if (d.fecha < c.inicio) c.inicio = d.fecha
    if (d.fecha > c.fin) c.fin = d.fecha
    cubetas.set(clave, c)
  }
  return [...cubetas.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([clave, c]) => {
    const valor = c.valor
    if (modo === 'dia') return { x: clave, valor, etiqueta: dm(clave), titulo: fechaLarga(clave) }
    if (modo === 'semana') return { x: clave, valor, etiqueta: dm(c.inicio), titulo: `Semana del ${dm(c.inicio)} al ${dm(c.fin)}` }
    const m = Number(clave.slice(5, 7)) - 1
    return { x: clave, valor, etiqueta: MESES[m].slice(0, 3), titulo: `${MESES[m][0].toUpperCase()}${MESES[m].slice(1)} ${clave.slice(0, 4)}${c.inicio === desde && c.fin === hasta ? '' : ''}` }
  })
}
