import { headers } from 'next/headers'
import { NextResponse } from 'next/server'
import { getContexto } from '@/lib/context'
import { fechaCorta, formatoHoraDe, horaFmt, horaHs } from '@/lib/fechas'
import { colorValido, normalizarMarca, origenCrm, urlAbsoluta } from '@/lib/marca'
import { numeroVisible } from '@/lib/reservas'
import { createAdminClient } from '@/lib/supabase/server'
import { cargarPorTurno } from '@/lib/turnos-servidor'
import { turnoDe } from '@/lib/turnos-web'
import { UUID } from '@/lib/validar'
import { tarjetaReserva } from '@/lib/reserva-imagen'
import { leerConfigImagen, urlImagen } from '@/lib/reserva-imagen-cloudinary'

export const dynamic = 'force-dynamic'

/** Luminosidad 0–1 de un color #rrggbb (para elegir texto claro u oscuro sobre el fondo de la marca). */
function luz(hex: string): number {
  const h = hex.replace('#', ''), c = h.length === 3 ? h.split('').map((x) => x + x).join('') : h
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** El logo como imagen incrustada (satori solo lee PNG y JPG; si no se puede, la tarjeta va sin logo). */
async function logoIncrustado(url: string | null): Promise<string | null> {
  if (!url) return null
  try {
    const h = await headers()
    const host = origenCrm() || `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host')}`
    const abs = urlAbsoluta(url), completa = abs?.startsWith('/') ? host + abs : abs
    if (!completa) return null
    const r = await fetch(completa, { signal: AbortSignal.timeout(5000) })
    const tipo = r.headers.get('content-type')?.split(';')[0] ?? ''
    if (!r.ok || !['image/png', 'image/jpeg'].includes(tipo)) return null
    return `data:${tipo};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`
  } catch { return null }
}

/**
 * Comprobante de «reserva confirmada» como imagen (para copiarla o descargarla desde el panel y mandarla al cliente).
 * Con la marca del negocio (logo y colores); solo para reservas confirmadas. `?descargar=1` la baja como archivo.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getContexto()
  const { id } = await params
  const no = (texto: string, status: number) => new NextResponse(texto, { status })
  if (ctx.esMarketing || !UUID.test(id)) return no('No se encontró la reserva', 404)
  // se lee con la sesión del usuario: las reglas de la base ya limitan por negocio y por sede
  const { data: r } = await ctx.supabase.from('reservas')
    .select('numero, numero_sede, cliente_nombre, fecha, hora, cantidad_personas, ubicacion, sucursal_id, estado, turno_origen:datos_origen->>turno')
    .eq('id', id).eq('negocio_id', ctx.negocio.id).is('eliminado_en', null).maybeSingle()
  if (!r) return no('No se encontró la reserva', 404)
  if (r.estado !== 'confirmada') return no('El comprobante es solo para reservas confirmadas', 409)

  const porTurno = await cargarPorTurno(ctx.supabase, ctx.negocio.id)
  const turno = porTurno ? turnoDe(porTurno, { hora: r.hora as string | null, turno_origen: r.turno_origen as string | null }) : null
  const fh = formatoHoraDe(ctx.negocio.zona_horaria)
  const numero = numeroVisible({ numero: r.numero as number, numero_sede: r.numero_sede as number | null })
  const descargar = new URL(req.url).searchParams.get('descargar') === '1'
  const archivo = `reserva-${numero}-${String(r.cliente_nombre).normalize('NFD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase().slice(0, 40) || 'cliente'}.png`
  const entregar = (cuerpo: BodyInit | null) => new Response(cuerpo, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', ...(descargar ? { 'Content-Disposition': `attachment; filename="${archivo}"` } : {}) } })

  // si el negocio tiene su plantilla de Cloudinary (la de sus bots), se usa esa; si no se pudo bajar, se cae a la tarjeta propia
  const plantilla = leerConfigImagen((ctx.negocio.modulos as Record<string, unknown> | null)?.comprobante_imagen)
  if (plantilla) {
    try {
      const hora = r.hora ? String(r.hora).slice(0, 5) : ''
      const turnoImg = turno ?? (hora ? (hora < '16:00' ? 'ALMUERZO' : 'CENA') : '')
      const fechaImg = r.fecha ? fechaCorta(r.fecha as string) : ''
      const horaImg = hora ? horaFmt(hora, fh) : ''
      const cant = Number(r.cantidad_personas)
      const nombre = String(r.cliente_nombre).normalize('NFC').trim().replace(/\s+/g, ' ')
      const url = urlImagen(plantilla, {
        numero: String(numero), numero_hash: `#${numero}`, nombre,
        nombre_titulo: nombre.toLocaleLowerCase('es').replace(/(^|[\s'-])(\p{L})/gu, (_m, a: string, l: string) => a + l.toLocaleUpperCase('es')),
        personas: String(cant), personas_txt: cant > 0 ? `${cant} ${cant === 1 ? 'persona' : 'personas'}` : '-',
        fecha: fechaImg, turno: turnoImg, hora: horaImg,
        fecha_turno: [fechaImg, turnoImg].filter(Boolean).join(' '), fecha_hora: [fechaImg, horaImg].filter(Boolean).join(' '),
        ubicacion: String(r.ubicacion ?? ''),
      })
      const x = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) })
      if (x.ok && x.headers.get('content-type')?.startsWith('image/')) return entregar(await x.arrayBuffer())
      console.error('comprobante cloudinary', x.status)
    } catch (e) { console.error('comprobante cloudinary', e) }
  }

  const { data: cfg } = await createAdminClient().from('reservas_web_config').select('marca').eq('negocio_id', ctx.negocio.id).maybeSingle()
  const marca = normalizarMarca(cfg?.marca)
  const fondo = colorValido(marca.color_fondo) ? marca.color_fondo! : '#0b0b0b'
  const acento = colorValido(marca.color_acento) ? marca.color_acento! : '#c8e62b'
  const claro = luz(fondo) > 0.5
  const texto = claro ? '#1b1b1b' : '#f4f4f0', suave = claro ? '#6b6b66' : '#9b9b94', linea = claro ? '#d9d9d2' : '#2c2c2a'
  const logo = await logoIncrustado(marca.logo_url)

  const fecha = r.fecha
    ? new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${r.fecha}T12:00:00Z`))
    : 'A coordinar'
  const sede = ctx.sedesTodas.length > 1 ? ctx.sedesTodas.find((x) => x.id === r.sucursal_id)?.nombre ?? null : null
  const personas = r.cantidad_personas as number
  const filas: [string, string][] = [
    ['Titular', String(r.cliente_nombre)],
    ['Fecha', fecha.charAt(0).toUpperCase() + fecha.slice(1)],
    ...(porTurno ? (turno ? [['Turno', turno] as [string, string]] : []) : r.hora ? [['Hora', horaHs(r.hora as string, fh)] as [string, string]] : []),
    ['Personas', String(personas)],
    ...(r.ubicacion ? [['Ubicación', String(r.ubicacion)] as [string, string]] : []),
    ...(sede ? [['Sede', sede] as [string, string]] : []),
  ]
  const imagen = tarjetaReserva({ nombre: ctx.negocio.nombre, lema: marca.lema, logo, fondo, acento, texto, suave, linea, numero, filas })
  return entregar(imagen.body)
}
