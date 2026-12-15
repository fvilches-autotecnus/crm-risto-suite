/**
 * Qué responde el bot de WhatsApp cuando el cliente elige «reservar para hoy»: según el día y la hora en que escribe, un mensaje propio o el mensaje
 * automático con el link de reservas (lo que sale por defecto). «Para otro día» siempre manda el automático.
 * La lista es ordenada: manda la primera regla que coincide y, si no coincide ninguna, va el automático.
 * Una regla puede pedir además que el turno de hoy esté «lleno» o «con lugar» (migración 0152): la base lo mira con el aforo, igual que el «Completo» del sitio.
 * La elección la hace la base (app.regla_reserva_vigente, migraciones 0142 y 0152); acá está la misma lógica para el «probar» de Configuración.
 */
export interface ReglaReserva {
  id: string
  nombre: string
  activa: boolean
  /** 0 = domingo … 6 = sábado. Vacío = todos los días. */
  dias: number[]
  /** 'HH:MM'. Las dos vacías = todo el día. Si `hasta` es anterior a `desde`, la franja cruza la medianoche y el día es el de arranque. */
  desde: string
  hasta: string
  /** 'AAAA-MM-DD', opcionales (para una fecha o un período puntual). */
  fecha_desde: string
  fecha_hasta: string
  accion: 'mensaje' | 'link'
  /** Con quien escribe «hoy», ¿cómo tiene que estar el turno? 'cualquiera' = no se mira. */
  lugar: 'cualquiera' | 'lleno' | 'con_lugar'
  /** 'HH:MM' de un horario del turno cuyo lugar se mira (ej. 12:00 almuerzo, 21:00 cena). Solo si `lugar` no es 'cualquiera'. */
  turno_hora: string
  /** El mensaje. Se pueden escribir varias versiones separadas por una línea con `---`: el bot alterna sin repetir la anterior. */
  mensaje: string
}

/** El mensaje automático que ya manda el bot (es el texto que está en el workflow de n8n: si cambia allá, cambiarlo acá). */
export const MENSAJE_AUTOMATICO = 'Para reservar, modificar o cancelar tu reserva ingresá a este link 👇🏻\n(link de reservas)\n\nAl terminar se abre WhatsApp con tu solicitud ya escrita: *enviá ese mensaje* para que quede registrada.'
export const MAX_REGLAS = 20
export const MAX_MENSAJE = 2500
/** Separa las versiones de un mensaje (una línea con `---`). */
export const versionesDe = (mensaje: string) => mensaje.split(/\n\s*---\s*\n/).map((v) => v.trim()).filter(Boolean)
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/
const FECHA = /^\d{4}-\d{2}-\d{2}$/

/** Lee lo guardado (jsonb) descartando lo que no tenga la forma correcta. */
export function leerReglas(crudo: unknown): ReglaReserva[] {
  if (!Array.isArray(crudo)) return []
  const texto = (v: unknown) => (typeof v === 'string' ? v : '')
  return crudo.filter((r): r is Record<string, unknown> => !!r && typeof r === 'object').slice(0, MAX_REGLAS).map((r, i) => ({
    id: texto(r.id) || `regla-${i}`,
    nombre: texto(r.nombre),
    activa: r.activa !== false,
    dias: Array.isArray(r.dias) ? r.dias.filter((d): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6) : [],
    desde: HORA.test(texto(r.desde)) ? texto(r.desde) : '',
    hasta: HORA.test(texto(r.hasta)) ? texto(r.hasta) : '',
    fecha_desde: FECHA.test(texto(r.fecha_desde)) ? texto(r.fecha_desde) : '',
    fecha_hasta: FECHA.test(texto(r.fecha_hasta)) ? texto(r.fecha_hasta) : '',
    accion: r.accion === 'mensaje' ? 'mensaje' : 'link',
    lugar: r.lugar === 'lleno' || r.lugar === 'con_lugar' ? r.lugar : 'cualquiera',
    turno_hora: HORA.test(texto(r.turno_hora)) ? texto(r.turno_hora) : '',
    mensaje: texto(r.mensaje),
  }))
}

/** Lo que no se puede guardar, o null si está todo bien. */
export function falloReglas(reglas: ReglaReserva[]): string | null {
  if (reglas.length > MAX_REGLAS) return `Hasta ${MAX_REGLAS} reglas`
  for (const [i, r] of reglas.entries()) {
    const cual = r.nombre.trim() ? `«${r.nombre.trim()}»` : `la regla ${i + 1}`
    if (r.nombre.length > 60) return `El nombre de ${cual} puede tener hasta 60 letras`
    if ([r.desde, r.hasta].some((h) => h !== '' && !HORA.test(h))) return `Revisá el horario de ${cual} (ej. 20:00)`
    if (r.desde !== '' && r.desde === r.hasta) return `En ${cual}, «desde» y «hasta» no pueden ser la misma hora (dejá las dos vacías para todo el día)`
    if ([r.fecha_desde, r.fecha_hasta].some((f) => f !== '' && !FECHA.test(f))) return `Revisá las fechas de ${cual}`
    if (r.lugar !== 'cualquiera' && !r.turno_hora) return `En ${cual}, elegí el horario del turno cuyo lugar se mira (ej. 12:00)`
    if (r.fecha_desde && r.fecha_hasta && r.fecha_hasta < r.fecha_desde) return `En ${cual}, la fecha final es anterior a la inicial`
    if (r.mensaje.length > MAX_MENSAJE) return `El mensaje de ${cual} puede tener hasta ${MAX_MENSAJE} letras`
  }
  return null
}

const diaAnterior = (fecha: string) => new Date(Date.parse(fecha + 'T12:00:00Z') - 86_400_000).toISOString().slice(0, 10)

/** La primera regla que vale para alguien que escribe ese día a esa hora, o null (va el link). `lleno` es cómo está el turno (solo para el «probar»; la base lo mira de verdad). */
export function reglaVigente(reglas: ReglaReserva[], fecha: string, hora: string, lleno: boolean | null = null): ReglaReserva | null {
  if (!FECHA.test(fecha) || !HORA.test(hora)) return null
  for (const r of reglas) {
    if (!r.activa || (r.accion === 'mensaje' && !r.mensaje.trim())) continue   // sin mensaje escrito no cuenta
    const desde = r.desde || '00:00', hasta = r.hasta || '24:00'
    let dia = fecha
    if (desde < hasta) { if (!(hora >= desde && hora < hasta)) continue }
    else if (hora < hasta) dia = diaAnterior(fecha)   // la franja arrancó ayer
    else if (hora < desde) continue
    if (r.dias.length > 0 && !r.dias.includes(new Date(dia + 'T12:00:00Z').getUTCDay())) continue
    if (r.fecha_desde && dia < r.fecha_desde) continue
    if (r.fecha_hasta && dia > r.fecha_hasta) continue
    if (r.lugar !== 'cualquiera' && (!r.turno_hora || lleno === null || (r.lugar === 'lleno') !== lleno)) continue
    return r
  }
  return null
}
