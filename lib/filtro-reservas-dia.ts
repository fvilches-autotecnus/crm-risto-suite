import { SIN_RRPP } from '@/lib/columnas-reservas'
import { numeroVisible, type Reserva } from '@/lib/reservas'

/** Búsqueda y filtros de la lista de reservas del inicio (viven en la URL: ?q=&estado=&tipo=&turno=&ubic=&rrpp=). Solo afectan la lista: el aforo y los totales siguen mostrando el día completo. */
export interface FiltroDia { q: string; estado: string; tipo: string; turno: string; ubic: string; rrpp: string }

export const FILTRO_DIA_VACIO: FiltroDia = { q: '', estado: '', tipo: '', turno: '', ubic: '', rrpp: '' }

const limpio = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 80) : '')

export function leerFiltroDia(sp: Partial<Record<keyof FiltroDia, string | undefined>>): FiltroDia {
  return { q: limpio(sp.q), estado: limpio(sp.estado), tipo: limpio(sp.tipo), turno: limpio(sp.turno), ubic: limpio(sp.ubic), rrpp: limpio(sp.rrpp) }
}

export const hayFiltroDia = (f: FiltroDia) => Object.values(f).some(Boolean)

/** Sin tildes ni mayúsculas, para que «jose» encuentre «José». */
const plano = (t: string | null | undefined) => (t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function aplicarFiltroDia<T extends Pick<Reserva, 'estado' | 'tipo_reserva' | 'turno' | 'ubicacion' | 'rrpp' | 'cliente_nombre' | 'cliente_telefono' | 'numero'> & { numero_sede?: number | null }>(lista: T[], f: FiltroDia): T[] {
  const texto = plano(f.q.replace(/^#/, ''))
  const digitos = f.q.replace(/\D/g, '')
  const numero = /^#?\d{1,9}$/.test(f.q) ? Number(f.q.replace('#', '')) : null
  return lista.filter((r) => {
    if (f.estado && r.estado !== f.estado) return false
    if (f.tipo && r.tipo_reserva !== f.tipo) return false
    if (f.turno && (r.turno ?? '').toUpperCase() !== f.turno.toUpperCase()) return false
    if (f.ubic && r.ubicacion !== f.ubic) return false
    if (f.rrpp && (f.rrpp === SIN_RRPP ? !!r.rrpp : r.rrpp !== f.rrpp)) return false
    if (!f.q) return true
    return plano(r.cliente_nombre).includes(texto)
      || (digitos.length >= 3 && (r.cliente_telefono ?? '').replace(/\D/g, '').includes(digitos))
      || (numero !== null && numeroVisible(r) === numero)
  })
}
