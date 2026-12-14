/** Lista de espera (módulo `lista_espera`): lo que comparten el panel, el sitio público y el link personal. */
/** 'viernes 11 de diciembre' (para hablarle al cliente). */
export const fechaHablada = (fecha: string) => new Date(fecha + 'T12:00:00Z').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(',', '')

import { ORIGEN_RESERVAS, origenPublico } from '@/lib/origen-reservas'

export type EstadoEspera = 'pendiente' | 'esperando' | 'avisada' | 'reservando' | 'reservo' | 'vencida' | 'rechazo' | 'caducada' | 'quitada' | 'fallo_envio'

export const ESTADOS_ESPERA: Record<EstadoEspera, { texto: string; clase: string }> = {
  pendiente: { texto: 'Sin confirmar', clase: 'bg-rs-raised text-rs-muted' },
  esperando: { texto: 'Esperando', clase: 'bg-rs-raised text-rs-text' },
  avisada: { texto: 'Avisada · lugar retenido', clase: 'bg-rs-warn/20 text-rs-warn' },
  reservando: { texto: 'Reservando', clase: 'bg-rs-warn/20 text-rs-warn' },
  reservo: { texto: 'Reservó', clase: 'bg-rs-ok/20 text-rs-ok' },
  vencida: { texto: 'Venció', clase: 'bg-rs-danger/15 text-rs-danger' },
  rechazo: { texto: 'No puede ir', clase: 'bg-rs-danger/15 text-rs-danger' },
  caducada: { texto: 'Cerraron las reservas', clase: 'bg-rs-raised text-rs-muted' },
  quitada: { texto: 'Quitada', clase: 'bg-rs-raised text-rs-muted' },
  fallo_envio: { texto: 'No salió el aviso', clase: 'bg-rs-danger/15 text-rs-danger' },
}

export interface EntradaEspera {
  id: string; fecha: string; hora: string; personas: number; ubicacion: string | null; ubicacion_ofrecida: string | null; nombre: string; telefono: string
  observaciones: string | null; estado: EstadoEspera; token: string | null; anotada_en: string; vence_en: string | null; nota: string | null; sucursal_id: string | null
}

export type Franja = [string, string]
export interface ConfigEspera {
  envio: 'manual' | 'automatico'; ventanas: Record<string, Franja[]>; dia_desde: string; dia_hasta: string
  horas_urgente: number; vencimiento_min: number; vencimiento_urgente_min: number
  /** Número que recibe las inscripciones (null = el del local) y origen que queda en las reservas que salen de la lista. */
  whatsapp: string | null; origen: string
}
export const CONFIG_ESPERA_DEFECTO: ConfigEspera = {
  envio: 'manual', ventanas: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [['09:00', '11:00'], ['14:00', '17:00']] as Franja[]])),
  dia_desde: '09:00', dia_hasta: '21:00', horas_urgente: 24, vencimiento_min: 120, vencimiento_urgente_min: 30, whatsapp: null, origen: 'lista-espera',
}

/** El mensaje que la persona manda para anotarse. Los bots lo reconocen por el encabezado y el código, igual que una solicitud de reserva. */
export const mensajeInscripcion = (d: { local: string; codigo: string; nombre: string; fecha: string; hora: string; personas: number }) =>
  `SOLICITUD DE RESERVA - ${d.local} (lista de espera)\nCódigo: ${d.codigo}\n\nNombre: ${d.nombre}\nDía: ${fechaHablada(d.fecha)}\nHora: ${d.hora}\nPersonas: ${d.personas}`

/** Los nombres se guardan en mayúsculas: en el mensaje va solo el de pila, con inicial mayúscula. */
export const nombreDePila = (nombre: string) => { const n = (nombre.trim().split(/\s+/)[0] ?? '').toLocaleLowerCase('es-AR'); return n ? n[0].toLocaleUpperCase('es-AR') + n.slice(1) : '' }

export const linkEspera = (origen: string, slug: string, token: string) => (ORIGEN_RESERVAS ? `${ORIGEN_RESERVAS}/${slug}/e/${token}` : `${origenPublico(origen)}/reservar/${slug}/e/${token}`)

/** Los mensajes que se mandan desde el link personal: solo valen desde el mismo número que se anotó. */
export const mensajeConfirmacion = (local: string, codigo: string, voy: boolean) => `SOLICITUD DE RESERVA - ${local} (${voy ? 'confirmo mi lugar' : 'no voy a poder'})\nCódigo: ${codigo}`

/** 'AAAA-MM-DD HH:MM' → 'las 16:00' (si es hoy) o 'las 16:00 del 11/12'. */
export const textoVence = (vence: string, hoy: string) => (vence.slice(0, 10) === hoy ? `las ${vence.slice(11, 16)}` : `las ${vence.slice(11, 16)} del ${vence.slice(8, 10)}/${vence.slice(5, 7)}`)

export function mensajeEspera(d: { nombre: string; local: string; fecha: string; hora: string; personas: number; vence: string; hoy: string; link: string }) {
  return `¡Hola ${nombreDePila(d.nombre)}! Se liberó un lugar en ${d.local} para el ${fechaHablada(d.fecha)} a las ${d.hora} (${d.personas} ${d.personas === 1 ? 'persona' : 'personas'}). Te lo guardamos hasta ${textoVence(d.vence, d.hoy)}.\n\nConfirmalo acá (el link es solo para vos): ${d.link}\n\nSi no podés, no hace falta que respondas.`
}

export const ERRORES_ESPERA: Record<string, string> = {
  sin_whatsapp: 'Este local todavía no tiene un WhatsApp para la lista de espera.', no_disponible: 'La lista de espera no está disponible.', datos_invalidos: 'Revisá los datos.', personas_invalidas: 'Esa cantidad de personas no está permitida.', personas_orden_llegada: 'Para esa cantidad de personas no tomamos reserva: podés acercarte por orden de llegada.',
  falta_nombre: 'Escribí tu nombre.', telefono_invalido: 'Revisá el teléfono: va con el código de área, sin 0 ni 15.', horario_invalido: 'Ese horario no está disponible.',
  ubicacion_invalida: 'Elegí una ubicación.', cerrado: 'Ya cerraron las reservas de ese turno.', hay_lugar: 'Todavía hay lugar en otra ubicación: elegí “cualquier ubicación” y reservá directamente.',
  ya_anotado: 'Ya estás en la lista para ese horario.', demasiadas: 'Hay demasiadas anotaciones seguidas. Probá más tarde.', sin_lugar: 'No hay lugar para ese grupo en este momento.',
  no_esta_esperando: 'Esa persona ya no está esperando.', vencido: 'Este link venció.', no_se_pudo: 'No pudimos registrar la reserva. Comunicate con el local.',
}
