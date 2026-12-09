/** Marca propia del sitio de reservas de un local. Todo es opcional: sin datos, el sitio usa la identidad de Risto Suite. */
/** `logo_forma`: 'redondo' (por defecto) recorta el logo en círculo; 'libre' lo muestra entero, con su propia forma (para logos anchos o con fondo transparente). */
/** `videos` (hasta 3, sin sonido) y `video_poster`: portada en movimiento detrás del logo, en el encabezado del sitio de reservas; si hay varios, se pasan uno tras otro. */
export interface Marca { logo_url: string | null; ornamento_url: string | null; color_fondo: string | null; color_acento: string | null; lema: string | null; logo_forma: 'redondo' | 'libre' | null; videos: string[] | null; video_poster: string | null; fuente: Fuente | null }
/** Letras propias que puede tener un sitio (se cargan en la página del sitio de reservas); sin elegir, se usa la del sistema. */
export const FUENTES = ['rubik', 'archivo'] as const
export type Fuente = (typeof FUENTES)[number]
export const MARCA_VACIA: Marca = { logo_url: null, ornamento_url: null, color_fondo: null, color_acento: null, lema: null, logo_forma: null, videos: null, video_poster: null, fuente: null }
export const MAX_VIDEOS_PORTADA = 3

const DOMINIO = process.env.CRM_ORIGEN ?? 'https://crm.ristosuite.app'
/** Dirección de este CRM tal como la ve el que abre el sitio (en producción el sitio puede estar publicado en otro dominio). */
export const origenCrm = () => (process.env.VERCEL_ENV === 'production' ? DOMINIO : '')

const RE_URL = /^(https:\/\/|\/)[^\s"'()<>\\]{1,300}$/
const RE_COLOR = /^#[0-9a-f]{6}$/i
export const urlValida = (v: unknown): v is string => typeof v === 'string' && RE_URL.test(v) && !v.startsWith('//')
export const colorValido = (v: unknown): v is string => typeof v === 'string' && RE_COLOR.test(v)
/** Las imágenes propias del CRM (que empiezan con /) se piden con dirección completa para que anden desde cualquier dominio. */
export const urlAbsoluta = (u: string | null) => (u && u.startsWith('/') ? origenCrm() + u : u)

/** Deja solo lo válido de lo que haya guardado (nunca llega a la página algo que no sea una dirección o un color). */
export function normalizarMarca(raw: unknown): Marca {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const lema = typeof o.lema === 'string' ? o.lema.trim().slice(0, 120) : ''
  const videos = Array.isArray(o.videos) ? (o.videos.filter(urlValida).slice(0, MAX_VIDEOS_PORTADA) as string[]) : []
  return {
    logo_url: urlValida(o.logo_url) ? o.logo_url : null, ornamento_url: urlValida(o.ornamento_url) ? o.ornamento_url : null,
    color_fondo: colorValido(o.color_fondo) ? o.color_fondo.toLowerCase() : null, color_acento: colorValido(o.color_acento) ? o.color_acento.toLowerCase() : null, lema: lema || null,
    logo_forma: o.logo_forma === 'libre' || o.logo_forma === 'redondo' ? o.logo_forma : null,
    videos: videos.length ? videos : null,
    video_poster: urlValida(o.video_poster) ? o.video_poster : null,
    fuente: FUENTES.find((f) => f === o.fuente) ?? null,
  }
}
export const tieneMarca = (m: Marca) => Object.values(m).some(Boolean)

type RGB = [number, number, number]
const aRgb = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB
const mezcla = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => Math.round(v + (b[i] - v) * t)) as RGB
const NEGRO: RGB = [0, 0, 0], BLANCO: RGB = [255, 255, 255]
const canal = (c: RGB) => c.join(' ')
const luz = (c: RGB) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }

/** Fondo liso para el ícono de la pestaña y la miniatura al compartir: el color del local cuando es claro (crema, papel…); null si es oscuro o no hay. */
export const fondoClaro = (m: Marca) => (m.color_fondo && luz(aRgb(m.color_fondo)) > 0.4 ? m.color_fondo : null)

/**
 * Ícono de la pestaña. Un logo ancho con fondo transparente se ve mal achicado: si el local tiene fondo claro,
 * el ícono es un cuadrado de ese color con el logo adentro (lo arma /reservar/<slug>/icono). Si no, se usa el logo tal cual.
 */
export function iconosMarca(m: Marca, slug: string) {
  const ico = fondoClaro(m) && m.logo_url ? `${origenCrm()}/reservar/${slug}/icono` : urlAbsoluta(m.logo_url)
  return ico ? { icon: ico, apple: ico } : undefined
}

/**
 * Paleta del sitio a partir de dos colores del local: el del fondo (oscuro) y el de acento (botones y resaltados).
 * Las demás tintas (tarjetas, bordes, texto) salen de mezclarlos, así siempre se leen bien y se mantiene el estilo oscuro de Risto Suite.
 * Devuelve las variables CSS que usa toda la interfaz (rs-*), o null si el local no eligió colores.
 */
export function variablesMarca(m: Marca): Record<string, string> | null {
  if (!m.color_fondo && !m.color_acento) return null
  if (m.color_fondo && luz(aRgb(m.color_fondo)) > 0.4) return variablesClaras(m.color_fondo, m.color_acento)   // fondo claro (crema, papel…): tema claro
  const v: Record<string, string> = {}
  if (m.color_fondo) {
    let f = aRgb(m.color_fondo)
    while (luz(f) > 0.12) f = mezcla(f, NEGRO, 0.12)   // el fondo siempre oscuro: el texto claro tiene que leerse
    const texto = mezcla(BLANCO, f, 0.06)
    Object.assign(v, {
      '--rs-bg': canal(mezcla(f, NEGRO, 0.3)), '--rs-header': canal(f), '--rs-card': canal(mezcla(f, BLANCO, 0.07)), '--rs-raised': canal(mezcla(f, BLANCO, 0.13)),
      '--rs-border': canal(mezcla(f, BLANCO, 0.17)), '--rs-control': canal(mezcla(f, BLANCO, 0.27)), '--rs-input': canal(mezcla(f, NEGRO, 0.25)),
      '--rs-text': canal(texto), '--rs-muted': canal(mezcla(texto, f, 0.42)),
    })
  }
  if (m.color_acento) {
    let a = aRgb(m.color_acento)
    while (luz(a) < 0.25) a = mezcla(a, BLANCO, 0.12)   // el acento siempre claro: se usa como texto y como botón sobre el fondo oscuro
    v['--rs-lime'] = canal(a)
    v['--rs-on-lime'] = canal(mezcla(m.color_fondo ? aRgb(m.color_fondo) : [13, 20, 0], NEGRO, 0.65))
  }
  return v
}

/**
 * Tema CLARO para un local cuyo color de fondo es claro (por ejemplo un crema): el fondo es ese color, las tarjetas un poco más claras, el texto un verde (o el tono del acento)
 * casi negro y el acento —que se usa en botones, precios y títulos— siempre oscuro para que se lea sobre el fondo claro. Los estados (ok, aviso, error) también pasan a tonos oscuros.
 */
function variablesClaras(fondo: string, acento: string | null): Record<string, string> {
  const f = aRgb(fondo)
  let a: RGB = acento ? aRgb(acento) : [31, 58, 31]
  while (luz(a) > 0.2) a = mezcla(a, NEGRO, 0.12)
  const texto = mezcla(a, NEGRO, 0.62)
  return {
    'color-scheme': 'light',
    '--rs-bg': canal(f), '--rs-header': canal(mezcla(f, NEGRO, 0.05)), '--rs-card': canal(mezcla(f, BLANCO, 0.55)), '--rs-raised': canal(mezcla(f, NEGRO, 0.07)),
    '--rs-border': canal(mezcla(f, NEGRO, 0.16)), '--rs-control': canal(mezcla(f, NEGRO, 0.3)), '--rs-input': canal(mezcla(f, BLANCO, 0.65)),
    '--rs-text': canal(texto), '--rs-muted': canal(mezcla(texto, f, 0.35)),
    '--rs-lime': canal(a), '--rs-on-lime': canal(mezcla(f, BLANCO, 0.3)),
    '--rs-ok': '30 110 60', '--rs-warn': '150 92 8', '--rs-danger': '176 42 36', '--rs-lav': '84 70 168',
  }
}

/** Nombre que encabeza el sitio: el del negocio y, si la dirección es de una sede, el de la sede (sin repetir el del negocio). */
export const nombreSitio = (negocio: string, sede?: string) => {
  if (!sede) return negocio
  const n = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  return n(sede).includes(n(negocio)) ? sede : `${negocio} ${sede}`
}

/** Lee los campos de marca de un formulario (marca_logo_url, marca_ornamento_url, marca_color_fondo, marca_color_acento, marca_lema, marca_video_1..3, marca_video_poster). */
export function leerMarca(fd: FormData): { ok: true; marca: Partial<Marca> } | { ok: false; error: string } {
  const g = (k: string) => String(fd.get(k) ?? '').trim()
  const m = { logo_url: g('marca_logo_url'), ornamento_url: g('marca_ornamento_url'), color_fondo: g('marca_color_fondo'), color_acento: g('marca_color_acento'), lema: g('marca_lema'), logo_forma: g('marca_logo_forma'), video_poster: g('marca_video_poster'), fuente: g('marca_fuente') }
  const videos = Array.from({ length: MAX_VIDEOS_PORTADA }, (_, i) => g(`marca_video_${i + 1}`)).filter(Boolean)
  for (const [k, n] of [['logo_url', 'El logo'], ['ornamento_url', 'El adorno'], ['video_poster', 'La imagen del video']] as const) if (m[k] && !urlValida(m[k])) return { ok: false, error: `${n} tiene que ser una dirección https://… o una ruta que empiece con / (sin espacios ni comillas)` }
  if (m.fuente && !FUENTES.some((f) => f === m.fuente)) return { ok: false, error: 'La letra elegida no es válida' }
  if (videos.some((v) => !urlValida(v))) return { ok: false, error: 'Cada video tiene que ser una dirección https://… o una ruta que empiece con / (sin espacios ni comillas)' }
  for (const [k, n] of [['color_fondo', 'El color de fondo'], ['color_acento', 'El color de acento']] as const) if (m[k] && !colorValido(m[k])) return { ok: false, error: `${n} va como #RRGGBB (por ejemplo #3a442c)` }
  if (m.logo_forma && m.logo_forma !== 'redondo' && m.logo_forma !== 'libre') return { ok: false, error: 'La forma del logo no es válida' }
  if (m.lema.length > 120) return { ok: false, error: 'La frase del local puede tener hasta 120 letras' }
  return { ok: true, marca: { ...(Object.fromEntries(Object.entries(m).filter(([, v]) => v)) as Partial<Marca>), ...(videos.length ? { videos } : {}) } }
}
