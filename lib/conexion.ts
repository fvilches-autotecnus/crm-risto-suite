/**
 * Conexión del WhatsApp del bot (WAHA): qué sesiones tiene cada negocio y cómo se muestran.
 * Las sesiones viven en negocios.modulos.waha_sesiones = [{ sesion, etiqueta? }]; las asigna Autotecnus (superadmin).
 * Lógica pura (sin servidor ni red): la usan el contexto, la pantalla, las acciones y las pruebas.
 */

/** numero = el WhatsApp que se espera en esa sesión (solo dígitos, con código de país): si se vincula otro, la pantalla avisa. */
export interface SesionWaha { sesion: string; etiqueta: string | null; numero: string | null }

/** Nombre de sesión de WAHA: letras, números, guion y guion bajo (el mismo patrón que valida n8n). */
export const SESION_RE = /^[A-Za-z0-9_-]{2,40}$/
export const MAX_SESIONES = 6

/** Lee waha_sesiones de lo guardado en el negocio; ignora lo que no tenga la forma correcta. */
export function leerSesionesWaha(modulos: unknown): SesionWaha[] {
  const crudo = (modulos as { waha_sesiones?: unknown } | null | undefined)?.waha_sesiones
  if (!Array.isArray(crudo)) return []
  const vistas = new Set<string>()
  const r: SesionWaha[] = []
  for (const x of crudo) {
    const sesion = typeof x === 'string' ? x : (x as { sesion?: unknown } | null)?.sesion
    if (typeof sesion !== 'string' || !SESION_RE.test(sesion) || vistas.has(sesion)) continue
    vistas.add(sesion)
    const et = typeof x === 'object' && x ? (x as { etiqueta?: unknown }).etiqueta : null
    const nro = typeof x === 'object' && x ? (x as { numero?: unknown }).numero : null
    r.push({ sesion, etiqueta: typeof et === 'string' && et.trim() ? et.trim().slice(0, 60) : null, numero: typeof nro === 'string' && /^\d{10,15}$/.test(nro) ? nro : null })
  }
  return r.slice(0, MAX_SESIONES)
}

/** Texto del formulario del superadmin: una sesión por línea, «Sesion | Etiqueta | Número esperado» (etiqueta y número son opcionales). */
export function sesionesATexto(s: SesionWaha[]): string {
  return s.map((x) => [x.sesion, x.etiqueta ?? (x.numero ? '' : null), x.numero].filter((p) => p !== null).join(' | ')).join('\n')
}

export function textoASesiones(texto: string): { sesiones: SesionWaha[] } | { error: string } {
  const sesiones: SesionWaha[] = []
  for (const linea of texto.split(/\r?\n/)) {
    const l = linea.trim()
    if (!l) continue
    const [sesion, etq, nro] = l.split('|')
    const nombre = sesion.trim()
    if (!SESION_RE.test(nombre)) return { error: `«${nombre.slice(0, 40)}» no es un nombre de sesión válido (solo letras, números, guion y guion bajo)` }
    if (sesiones.some((x) => x.sesion === nombre)) return { error: `La sesión «${nombre}» está repetida` }
    const etiqueta = (etq ?? '').trim().slice(0, 60)
    const numero = (nro ?? '').replace(/\D/g, '')
    if (numero && !/^\d{10,15}$/.test(numero)) return { error: `El número de «${nombre}» tiene que llevar código de país y área, solo dígitos (por ejemplo 5493416813458)` }
    sesiones.push({ sesion: nombre, etiqueta: etiqueta || null, numero: numero || null })
  }
  if (sesiones.length > MAX_SESIONES) return { error: `Máximo ${MAX_SESIONES} sesiones por negocio` }
  return { sesiones }
}

/** Lo que devuelve el webhook de n8n (ya normalizado por el servidor). */
export interface RespuestaConexion {
  estado: string                 // WORKING, SCAN_QR_CODE, STARTING, FAILED, STOPPED, NO_EXISTE, DESCONOCIDO
  numero: string | null          // número conectado, solo dígitos (o null si no hay)
  nombre: string | null          // nombre de perfil de WhatsApp
  qr: string | null              // data:image/png;base64,… cuando está esperando el escaneo
  reiniciada: boolean
}

export type Fase = 'conectado' | 'qr' | 'conectando' | 'caida' | 'error'

/** Cómo se muestra cada estado de WAHA. */
export function faseDe(estado: string): Fase {
  if (estado === 'WORKING') return 'conectado'
  if (estado === 'SCAN_QR_CODE') return 'qr'
  if (estado === 'STARTING') return 'conectando'
  if (estado === 'FAILED' || estado === 'STOPPED') return 'caida'
  return 'error'
}

const ult10 = (t: string | null | undefined) => String(t ?? '').replace(/\D/g, '').slice(-10)

/**
 * ¿El número conectado es uno de los WhatsApp cargados del negocio (o sus sedes)? Compara los últimos 10 dígitos (con o sin el 9 de Argentina).
 * null = no hay ningún número cargado con qué comparar.
 */
export function coincideConNegocio(numeroConectado: string | null, cargados: (string | null | undefined)[]): boolean | null {
  const n = ult10(numeroConectado)
  const lista = cargados.map(ult10).filter((x) => x.length >= 8)
  if (n.length < 8 || lista.length === 0) return null
  return lista.includes(n)
}

export function formatearNumero(n: string | null): string {
  const d = String(n ?? '').replace(/\D/g, '')
  if (!d) return ''
  if (/^549\d{10}$/.test(d)) return `+54 9 ${d.slice(3)}`
  return `+${d}`
}

/** Mensajes para el usuario según el código de error del servidor. */
export const ERRORES_CONEXION: Record<string, string> = {
  no_configurado: 'La conexión todavía no está habilitada en el servidor. Avisá a soporte.',
  sin_respuesta: 'No pudimos comunicarnos con el servidor de WhatsApp. Probá de nuevo en un momento.',
  no_se_puede_reiniciar: 'Esta conexión no se puede reiniciar ahora: está conectada o ya está arrancando.',
  fallo_reinicio: 'No se pudo iniciar la reconexión. Probá de nuevo en un minuto.',
  datos_invalidos: 'No se pudo procesar el pedido. Avisá a soporte.',
  sin_permiso: 'No tenés permiso para reconectar el WhatsApp de este negocio.',
}
