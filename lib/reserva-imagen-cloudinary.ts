/**
 * Comprobante de reserva con la plantilla de Cloudinary del negocio (la misma que mandan sus bots por WhatsApp).
 * Se configura en `negocios.modulos.comprobante_imagen`:
 *   { base, plantilla, fuente, tamano, color, x, alin?, campos: [{ dato, y, x?, max?, fuente?, tamano?, color?, alin? }] }
 * Lo de arriba vale para todos los campos; cada campo puede pisarlo con lo suyo (x, fuente, tamano, color, alin).
 * `dato` es uno de DATOS (abajo). La imagen siempre se pide como PNG (para poder copiarla).
 */
export type DatoImagen =
  | 'numero' | 'numero_hash' | 'nombre' | 'nombre_titulo' | 'personas' | 'personas_txt'
  | 'fecha' | 'turno' | 'fecha_turno' | 'fecha_hora' | 'hora' | 'ubicacion'
export type Alineacion = 'left' | 'center' | 'right'
export interface CampoImagen { dato: DatoImagen; y: number; x?: number; max?: number; fuente?: string; tamano?: number; color?: string; alin?: Alineacion }
export interface ConfigImagen { base: string; plantilla: string; fuente: string; tamano: number; color: string; x: number; alin?: Alineacion; campos: CampoImagen[] }

const DATOS: DatoImagen[] = [
  'numero', 'numero_hash', 'nombre', 'nombre_titulo', 'personas', 'personas_txt',
  'fecha', 'turno', 'fecha_turno', 'fecha_hora', 'hora', 'ubicacion',
]
const ALIN: Alineacion[] = ['left', 'center', 'right']
const BASE = 'https://res.cloudinary.com/'
const num = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const fuenteOk = (s: unknown): s is string => typeof s === 'string' && /^[\w.\-]+$/.test(s)
const colorOk = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-fA-F]{6}$/.test(s)
const alinOk = (a: unknown) => a === undefined || ALIN.includes(a as Alineacion)

/** Lee la configuración guardada; si falta algo o no es de Cloudinary, devuelve null (y se usa la tarjeta propia del CRM). */
export function leerConfigImagen(raw: unknown): ConfigImagen | null {
  const c = raw as Partial<ConfigImagen> | null | undefined
  if (!c || typeof c !== 'object') return null
  if (typeof c.base !== 'string' || !c.base.startsWith(BASE) || !c.base.endsWith('/')) return null
  if (typeof c.plantilla !== 'string' || !/^(?:[\w.\-/]|%[0-9A-Fa-f]{2})+$/.test(c.plantilla)) return null
  if (!fuenteOk(c.fuente) || !colorOk(c.color) || !num(c.tamano) || !num(c.x) || !alinOk(c.alin)) return null
  if (!Array.isArray(c.campos) || !c.campos.length || c.campos.length > 10) return null
  for (const k of c.campos as CampoImagen[]) {
    if (!k || !DATOS.includes(k.dato) || !num(k.y)) return null
    if (k.x !== undefined && !num(k.x)) return null
    if (k.tamano !== undefined && !num(k.tamano)) return null
    if (k.max !== undefined && !num(k.max)) return null
    if (k.fuente !== undefined && !fuenteOk(k.fuente)) return null
    if (k.color !== undefined && !colorOk(k.color)) return null
    if (!alinOk(k.alin)) return null
  }
  return { base: c.base, plantilla: c.plantilla, fuente: c.fuente, tamano: c.tamano, color: c.color, x: c.x, alin: c.alin, campos: c.campos as CampoImagen[] }
}

/** Dirección de la imagen: una capa de texto por dato (el texto va con doble codificación porque Cloudinary toma coma y barra como separadores). */
export function urlImagen(c: ConfigImagen, datos: Record<DatoImagen, string>): string {
  const enc = (v: string) => encodeURIComponent(encodeURIComponent(v))
  const capas = c.campos.map((k) => {
    const texto = datos[k.dato].slice(0, k.max ?? 40)
    return `co_rgb:${k.color ?? c.color},l_text:${k.fuente ?? c.fuente}_${k.tamano ?? c.tamano}_normal_${k.alin ?? c.alin ?? 'left'}:${enc(texto)}/fl_layer_apply,fl_no_overflow,g_center,x_${k.x ?? c.x},y_${k.y}/`
  }).join('')
  // siempre PNG: las plantillas .jpeg se piden con otra extensión y Cloudinary las convierte
  return c.base + capas + c.plantilla.replace(/\.(jpe?g|png|webp)$/i, '') + '.png'
}
