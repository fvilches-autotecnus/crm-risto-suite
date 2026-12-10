import { cookies } from 'next/headers'
import { NextResponse, type NextRequest } from 'next/server'
import { getContexto, NEGOCIO_COOKIE, SEDE_COOKIE } from '@/lib/context'
import { DEMO_ANTES_COOKIE, RUTAS_DEMO, SLUG_DEMO } from '@/lib/demo'

export const dynamic = 'force-dynamic'

/**
 * Lo abre el teléfono "CRM" de la pantalla /demo: deja elegido el negocio de demostración y redirige a la pantalla pedida.
 * Solo superadmin o usuario de demo. Elegir el negocio es una cookie del navegador: por eso al salir de la demo se devuelve el negocio anterior.
 */
export async function GET(req: NextRequest) {
  const ctx = await getContexto()
  const demo = ctx.negocios.find((n) => n.slug === SLUG_DEMO)
  if ((!ctx.esSuperadmin && !ctx.esDemo) || !demo) return NextResponse.redirect(new URL('/', req.url), { headers: { 'Cache-Control': 'no-store' } })
  const pedido = req.nextUrl.searchParams.get('ir') ?? '/'
  const destino = RUTAS_DEMO.has(pedido) ? pedido : '/'
  const jar = await cookies()
  if (ctx.negocio.id !== demo.id) {
    jar.set(DEMO_ANTES_COOKIE, ctx.negocio.id, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 12 })
    jar.set(NEGOCIO_COOKIE, demo.id, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 365 })
    jar.delete(SEDE_COOKIE)
  }
  return NextResponse.redirect(new URL(destino, req.url), { headers: { 'Cache-Control': 'no-store' } })
}
