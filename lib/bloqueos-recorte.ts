/**
 * Reabrir un turno en un rango de fechas = sacarle a los bloqueos existentes ese pedazo (esas fechas × los horarios del turno) y conservar el resto.
 * Un bloqueo es: desde una fecha hasta otra (o sin fin) y, opcionalmente, entre dos horas (hora_hasta no incluida, igual que en la base).
 */
export interface BloqueoFechas { fecha: string; fecha_hasta: string | null; sin_fin: boolean; hora_desde: string | null; hora_hasta: string | null }
export type PedazoBloqueo = BloqueoFechas

const FIN_DIA = '24:00'
const sumar = (f: string, n: number) => new Date(Date.parse(f + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const hh = (h: string | null | undefined) => (h ? h.slice(0, 5) : null)

/**
 * Qué queda de un bloqueo al reabrir [desde, hasta] en el tramo horario [hDesde, hHasta). null = el bloqueo no toca esa zona (no hay que cambiarlo);
 * [] = el bloqueo desaparece entero; si no, los pedazos que lo reemplazan.
 */
export function recortarBloqueo(b: BloqueoFechas, desde: string, hasta: string, hDesde: string, hHasta: string): PedazoBloqueo[] | null {
  const ini = b.fecha, fin = b.sin_fin ? null : (b.fecha_hasta ?? b.fecha)   // null = sin fin
  if (ini > hasta || (fin !== null && fin < desde)) return null
  const bd = hh(b.hora_desde) ?? '00:00', bh = b.hora_desde ? hh(b.hora_hasta) ?? FIN_DIA : FIN_DIA
  if (bd >= hHasta || bh <= hDesde) return null   // las horas no se tocan
  const pedazo = (a: string, z: string | null, d: string, h: string): PedazoBloqueo => {
    const entero = d === '00:00' && h === FIN_DIA
    return { fecha: a, fecha_hasta: z && z !== a ? z : null, sin_fin: z === null, hora_desde: entero ? null : d, hora_hasta: entero ? null : h === FIN_DIA ? '23:59' : h }
  }
  const out: PedazoBloqueo[] = []
  if (ini < desde) out.push(pedazo(ini, sumar(desde, -1), bd, bh))   // lo que está antes del rango, sin cambios
  if (fin === null || fin > hasta) out.push(pedazo(sumar(hasta, 1), fin, bd, bh))   // lo que está después
  const a = ini > desde ? ini : desde, z = fin === null || fin > hasta ? hasta : fin   // dentro del rango: se saca solo el tramo del turno
  if (bd < hDesde) out.push(pedazo(a, z, bd, hDesde))
  if (bh > hHasta) out.push(pedazo(a, z, hHasta, bh))
  return out
}

/** Las fechas (AAAA-MM-DD) de una lista, agrupadas en tramos consecutivos: [[desde, hasta], …]. */
export function tramosConsecutivos(fechas: string[]): [string, string][] {
  const o = [...new Set(fechas)].sort(), r: [string, string][] = []
  for (const f of o) { const u = r[r.length - 1]; if (u && sumar(u[1], 1) === f) u[1] = f; else r.push([f, f]) }
  return r
}
