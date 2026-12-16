/**
 * Shows y eventos (módulo "Shows"): cartelera con imagen, fecha, ubicación (o todo el local) y una de tres modalidades:
 *  · reserva  → se reserva mesa en el sitio de reservas del local (el enlace ya lleva la fecha, la ubicación y un código de campaña para medir cuántas reservas trajo)
 *  · derivada → las reservas las toma otra producción (enlace a su WhatsApp o su sitio)
 *  · entradas → solo entradas, a la venta en un sitio externo
 */
import { sinTildes } from '@/lib/validar'

export type ModalidadShow = 'reserva' | 'derivada' | 'entradas'

export const MODALIDADES: { clave: ModalidadShow; label: string; ayuda: string; boton: string }[] = [
  { clave: 'reserva', label: 'Reserva de mesa en el local', ayuda: 'El cliente reserva por el sitio de reservas, con la fecha del show ya elegida.', boton: 'Reservar mesa' },
  { clave: 'derivada', label: 'Reservas con otra producción', ayuda: 'Las toma otra producción: el botón lleva a su WhatsApp o a su sitio.', boton: 'Reservar con la producción' },
  { clave: 'entradas', label: 'Solo entradas', ayuda: 'Las entradas se venden en un sitio externo: el botón lleva a ese enlace.', boton: 'Comprar entradas' },
]
export const modalidadDe = (c: string) => MODALIDADES.find((m) => m.clave === c) ?? MODALIDADES[0]

export interface Show {
  id: string; titulo: string; descripcion: string | null; imagen_path: string | null
  fecha: string; hora: string | null; ubicacion_id: string | null; modalidad: ModalidadShow; enlace: string | null; visible: boolean
  /** Nombres de los turnos del sitio en que se da el show (migración 0126); vacío o null = todo el día. */
  turnos?: string[] | null
  /** Clave del tipo de reserva que corresponde al show (migración 0145): el enlace abre el sitio con ese tipo marcado. */
  tipo?: string | null
  /** Claves de los tipos de reserva que ofrece el show (migración 0153); vacío o null = sin definir. `tipo` guarda el primero. */
  tipos?: string[] | null
}

/** Los tipos de reserva del show: la lista nueva o, en un show viejo, su único tipo. */
export const tiposDeShow = (s: Pick<Show, 'tipo' | 'tipos'>): string[] => (s.tipos?.length ? s.tipos : s.tipo ? [s.tipo] : [])

/** Un show tal como lo ve el sitio de reservas: con la dirección de su imagen y el nombre de su ubicación (null = todo el local). */
export interface ShowWeb { id: string; titulo: string; descripcion: string | null; img: string | null; fecha: string; hora: string | null; ubicacion: string | null; modalidad: ModalidadShow; enlace: string | null; turnos: string[] }

/** ¿El show se da en ese turno? Sin turnos marcados = todo el día; sin turno elegido todavía = sí (se ve el aviso). Los nombres se comparan sin distinguir mayúsculas. */
export const showEnTurno = (turnos: string[] | null | undefined, turno: string | null | undefined) =>
  !turnos?.length || !turno || turnos.some((t) => t.trim().toLowerCase() === turno.trim().toLowerCase())

/** Limpia los turnos que llegan del navegador: sin repetidos ni vacíos, hasta 8 de 30 letras. */
export const limpiarTurnosShow = (l: unknown[]): string[] =>
  [...new Set(l.map((x) => String(x).trim().replace(/\s+/g, ' ')).filter((x) => x.length > 0 && x.length <= 30))].slice(0, 8)

/** Lo que escribe la persona en "enlace" → URL lista para usar. '' → null (sin enlace); algo que no es un enlace ni un teléfono → undefined. */
export function normalizarEnlace(texto: string): string | null | undefined {
  const s = texto.trim()
  if (!s) return null
  const digitos = s.replace(/[\s()+-]/g, '')
  if (/^\d{8,15}$/.test(digitos)) return `https://wa.me/${digitos}`   // un número de WhatsApp
  const url = /^https?:\/\//i.test(s) ? s : /^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(s) ? 'https://' + s : null
  if (!url) return undefined
  try { const u = new URL(url); return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined } catch { return undefined }
}

/** Código de campaña de las reservas que vienen de un show: "show-tributo-a-queen-1114" (título + día y mes). Se ve en Campañas. */
export const codigoCampanaShow = (titulo: string, fecha: string) =>
  `show-${sinTildes(titulo).slice(0, 22).replace(/-+$/, '')}-${fecha.slice(5, 7)}${fecha.slice(8, 10)}`.replace(/-+/g, '-')

/** Enlace (relativo) al sitio de reservas con la fecha, la ubicación, el turno (si es de uno solo), el tipo de reserva y la campaña del show. Pasa la ubicación solo si el show es de una. */
export function enlaceReservaShow(slug: string, s: Pick<Show, 'titulo' | 'fecha' | 'tipo' | 'tipos'> & { turnos?: string[] | null }, ubicacion: string | null): string {
  // si el show es de un solo turno, el enlace ya trae ese turno elegido (con varios turnos no se elige ninguno)
  const q = new URLSearchParams({ fecha: s.fecha, ...(ubicacion ? { ubicacion } : {}), ...(s.turnos?.length === 1 ? { turno: s.turnos[0] } : {}) })
  for (const t of tiposDeShow(s)) q.append('tipo', t)   // un tipo: se marca ese; varios: el sitio ofrece solo esos
  q.set('c', codigoCampanaShow(s.titulo, s.fecha))
  return `/reservar/${slug}?${q.toString()}`
}
