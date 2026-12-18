import type { Contexto } from '@/lib/context'
import { turnoRegla, vigente, type ReglaAforo } from '@/lib/aforo'
import type { FormatoHora } from '@/lib/fechas'
import type { TurnoElegible } from '@/lib/turnos-web'

/** «Llenar el aforo» a mano: un turno del día que un encargado marcó como completo (tabla aforo_llenado). El sitio y el bot lo tratan como lleno. */
export interface TurnoLlenable {
  titulo: string
  desde: string | null     // 'HH:MM:SS'; null = todo el día
  hasta: string | null
  incluye: boolean
  /** Id de la marca si el turno ya está llenado a mano; null si no. */
  marcaId: string | null
}

const hms = (h: string | null | undefined) => (h ? (h.length === 5 ? h + ':00' : h) : null)

/** Los turnos que se pueden llenar ese día: las franjas horarias de las reglas de aforo vigentes (o «todo el día» si no hay franjas). */
export function turnosLlenables(reglas: ReglaAforo[], fecha: string, porTurno: TurnoElegible[] | null | undefined, formato: FormatoHora): Omit<TurnoLlenable, 'marcaId'>[] {
  const vig = reglas.filter((g) => vigente(g, fecha))
  const conFranja = vig.filter((g) => g.hora_desde && g.hora_hasta)
  const base = conFranja.length ? conFranja : vig.filter((g) => !g.hora_desde)
  const vistos = new Map<string, Omit<TurnoLlenable, 'marcaId'>>()
  for (const g of base) {
    const desde = hms(g.hora_desde), hasta = hms(g.hora_hasta), incluye = g.incluye_hasta === true
    const clave = `${desde}|${hasta}|${incluye}`
    if (!vistos.has(clave)) vistos.set(clave, { titulo: turnoRegla(g, porTurno, formato), desde, hasta, incluye })
  }
  return [...vistos.values()].sort((a, b) => (a.desde ?? '').localeCompare(b.desde ?? ''))
}

export interface MarcaAforo { id: string; hora_desde: string | null; hora_hasta: string | null }

/** Las marcas de ese día que ve el usuario (las de toda la empresa y, con una sede elegida, las de esa sede). */
export async function marcasDelDia(ctx: Contexto, fecha: string): Promise<MarcaAforo[]> {
  let q = ctx.supabase.from('aforo_llenado').select('id, hora_desde, hora_hasta').eq('negocio_id', ctx.negocio.id).eq('fecha', fecha)
  if (ctx.sede) q = q.or(`sucursal_id.is.null,sucursal_id.eq.${ctx.sede.id}`)
  const { data } = await q
  return (data ?? []) as MarcaAforo[]
}

/** Une cada turno con su marca (una marca de todo el día cubre todos los turnos). */
export function conMarcas(turnos: Omit<TurnoLlenable, 'marcaId'>[], marcas: MarcaAforo[]): TurnoLlenable[] {
  return turnos.map((t) => ({ ...t, marcaId: marcas.find((m) => m.hora_desde === null || (hms(m.hora_desde) === t.desde && hms(m.hora_hasta) === t.hasta))?.id ?? null }))
}
