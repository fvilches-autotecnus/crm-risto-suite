import { cookies } from 'next/headers'
import { NextResponse, type NextRequest } from 'next/server'
import { getContexto, NEGOCIO_COOKIE, SEDE_COOKIE } from '@/lib/context'
import { DEMO_ANTES_COOKIE, SLUG_DEMO } from '@/lib/demo'

export const dynamic = 'force-dynamic'

/** Sale de la demo: vuelve al negocio que se estaba mirando antes (si sigue existiendo) y abre el panel. */
export async function GET(req: NextRequest) {
  const ctx = await getContexto()
  const jar = await cookies()
  const antes = jar.get(DEMO_ANTES_COOKIE)?.value
  const demo = ctx.negocios.find((n) => n.slug === SLUG_DEMO)
  if (antes && ctx.negocios.some((n) => n.id === antes && n.id !== demo?.id)) jar.set(NEGOCIO_COOKIE, antes, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 365 })
  else if (ctx.negocio.id === demo?.id) jar.delete(NEGOCIO_COOKIE)   // sin negocio anterior: que el panel elija el primero de la lista
  jar.delete(DEMO_ANTES_COOKIE)
  jar.delete(SEDE_COOKIE)
  return NextResponse.redirect(new URL('/', req.url), { headers: { 'Cache-Control': 'no-store' } })
}
