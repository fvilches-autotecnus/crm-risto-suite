// En qué días se ofrece un tipo de reserva. Es la misma regla que app.tipo_disponible en la base (migración 0123):
//   1) una excepción manda sobre todo; 2) un día extra se ofrece aunque no cumpla la regla ni esté en el período;
//   3) fuera del período (desde / hasta) no se ofrece; 4) y dentro, vale la regla: todos los días, ciertos días de la semana o fechas puntuales.
import { textoDias } from '@/lib/dias'
import { fechaCorta } from '@/lib/fechas'

export type ModoTipo = 'siempre' | 'semana' | 'fechas'

export interface ReglaTipo {
  modo: ModoTipo
  dias_semana: number[]
  fechas: string[]
  desde: string | null
  hasta: string | null
  fechas_extra: string[]
  fechas_excluidas: string[]
  /** Nombres de los turnos del sitio en que se ofrece el tipo (migración 0124); vacío = en todos. */
  turnos: string[]
}

export const REGLA_VACIA: ReglaTipo = { modo: 'siempre', dias_semana: [], fechas: [], desde: null, hasta: null, fechas_extra: [], fechas_excluidas: [], turnos: [] }
export const MAX_FECHAS_TIPO = 120
const ISO = /^\d{4}-\d{2}-\d{2}$/

/** Completa lo que falte (filas viejas, valores nulos de la base) para tener siempre una regla entera. */
export function reglaDe(t: { modo?: string | null; dias_semana?: (number | string)[] | null; fechas?: string[] | null; desde?: string | null; hasta?: string | null; fechas_extra?: string[] | null; fechas_excluidas?: string[] | null; turnos?: string[] | null }): ReglaTipo {
  return {
    modo: t.modo === 'semana' || t.modo === 'fechas' ? t.modo : 'siempre',
    dias_semana: (t.dias_semana ?? []).map(Number),
    fechas: t.fechas ?? [],
    desde: t.desde || null,
    hasta: t.hasta || null,
    fechas_extra: t.fechas_extra ?? [],
    fechas_excluidas: t.fechas_excluidas ?? [],
    turnos: t.turnos ?? [],
  }
}

/** ¿Se ofrece el tipo ese día? `fecha` es AAAA-MM-DD. */
export function tipoDisponibleEn(r: Partial<ReglaTipo> & { modo: ModoTipo }, fecha: string): boolean {
  if ((r.fechas_excluidas ?? []).includes(fecha)) return false
  if ((r.fechas_extra ?? []).includes(fecha)) return true
  if (r.desde && fecha < r.desde) return false
  if (r.hasta && fecha > r.hasta) return false
  if (r.modo === 'semana') return (r.dias_semana ?? []).includes(new Date(fecha + 'T12:00:00Z').getUTCDay())
  if (r.modo === 'fechas') return (r.fechas ?? []).includes(fecha)
  return true
}

const lista = (f: string[]) => [...f].sort().map(fechaCorta).join(', ')

/** Resumen en una frase: "Mié, desde 06/01 hasta 27/01, además 31/12, menos 13/01". */
export function resumenRegla(r: Partial<ReglaTipo> & { modo: ModoTipo }): string {
  const base = r.modo === 'semana' ? (textoDias(r.dias_semana) ?? 'todos los días') : r.modo === 'fechas' ? ((r.fechas ?? []).length ? lista(r.fechas ?? []) : 'fechas puntuales') : 'todos los días'
  const partes = [r.modo === 'siempre' ? 'Todos los días' : `Solo ${base}`]
  if (r.modo !== 'fechas') {
    if (r.desde && r.hasta) partes.push(`del ${fechaCorta(r.desde)} al ${fechaCorta(r.hasta)}`)
    else if (r.desde) partes.push(`desde el ${fechaCorta(r.desde)}`)
    else if (r.hasta) partes.push(`hasta el ${fechaCorta(r.hasta)}`)
    if ((r.fechas_extra ?? []).length) partes.push(`además ${lista(r.fechas_extra ?? [])}`)
  }
  if ((r.fechas_excluidas ?? []).length) partes.push(`menos ${lista(r.fechas_excluidas ?? [])}`)
  if ((r.turnos ?? []).length) partes.push(`solo en ${(r.turnos ?? []).join(' y ')}`)
  return partes.join(', ')
}

/** Valida y limpia una regla que viene del navegador. Devuelve la regla lista para guardar o el mensaje de error. */
export function limpiarRegla(r: Partial<ReglaTipo>, nombre: string): { ok: true; regla: ReglaTipo } | { ok: false; error: string } {
  const modo = r.modo ?? 'siempre'
  if (!['siempre', 'semana', 'fechas'].includes(modo)) return { ok: false, error: `El tipo “${nombre}” tiene una disponibilidad no válida` }
  const fechasOk = (l: unknown) => [...new Set((Array.isArray(l) ? l : []).map(String).filter((f) => ISO.test(f)))].sort()
  const dias = [...new Set((r.dias_semana ?? []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
  const fechas = fechasOk(r.fechas), extra = fechasOk(r.fechas_extra), excl = fechasOk(r.fechas_excluidas)
  if (modo === 'semana' && dias.length === 0) return { ok: false, error: `Elegí los días de la semana del tipo “${nombre}”` }
  if (modo === 'fechas' && fechas.length === 0) return { ok: false, error: `Agregá al menos una fecha al tipo “${nombre}”` }
  for (const l of [fechas, extra, excl]) if (l.length > MAX_FECHAS_TIPO) return { ok: false, error: `El tipo “${nombre}” tiene demasiadas fechas (máximo ${MAX_FECHAS_TIPO} en cada lista)` }
  const turnos = [...new Set((Array.isArray(r.turnos) ? r.turnos : []).map((x) => String(x).trim().replace(/\s+/g, ' ')).filter((x) => x.length > 0 && x.length <= 30))].slice(0, 8)
  const desde = r.desde && ISO.test(r.desde) ? r.desde : null, hasta = r.hasta && ISO.test(r.hasta) ? r.hasta : null
  if (r.desde && !desde) return { ok: false, error: `La fecha “desde” del tipo “${nombre}” no es válida` }
  if (r.hasta && !hasta) return { ok: false, error: `La fecha “hasta” del tipo “${nombre}” no es válida` }
  if (desde && hasta && desde > hasta) return { ok: false, error: `En el tipo “${nombre}” la fecha “hasta” es anterior a “desde”` }
  // las fechas puntuales ya son una lista de días: no usan período, días extra ni excepciones
  return {
    ok: true,
    regla: {
      modo, dias_semana: modo === 'semana' ? dias : [], fechas: modo === 'fechas' ? fechas : [],
      desde: modo === 'fechas' ? null : desde, hasta: modo === 'fechas' ? null : hasta,
      fechas_extra: modo === 'fechas' ? [] : extra, fechas_excluidas: modo === 'fechas' ? [] : excl,
      turnos,   // los turnos valen para cualquier modo
    },
  }
}
