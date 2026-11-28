import { crearReservaPublica, type DatosReservaWeb } from '../actions'
import { conCodigo } from '@/lib/codigos-error'

// Envío de la solicitud de reserva por fetch (el sitio lo corta a los 20 s si no responde). Hace lo mismo que la acción `crearReservaPublica`.
// Responde con CORS abierto porque el sitio también se sirve desde reservas.ristosuite.app (dominio corto), que solo reenvía la página y no esta ruta.
// Se manda como text/plain para que el navegador no haga la consulta previa (preflight).
export const dynamic = 'force-dynamic'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' }
const MAX_BYTES = 8000

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS })
}

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params
  let datos: unknown
  try {
    const texto = await req.text()
    if (texto.length > MAX_BYTES) return Response.json({ ok: false, error: 'Datos no válidos' }, { status: 413, headers: CORS })
    datos = JSON.parse(texto)
  } catch {
    return Response.json({ ok: false, error: 'Datos no válidos' }, { status: 400, headers: CORS })
  }
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return Response.json({ ok: false, error: 'Datos no válidos' }, { status: 400, headers: CORS })
  try {
    const r = await crearReservaPublica(slug, datos as DatosReservaWeb)
    return Response.json(r, { headers: CORS })
  } catch (e) {
    console.error('[reservas-web] /enviar:', e instanceof Error ? e.message : e)
    return Response.json({ ok: false, error: conCodigo('No pudimos guardar tu solicitud. Probá de nuevo.', 4003) }, { status: 500, headers: CORS })
  }
}
