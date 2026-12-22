import { NextResponse } from 'next/server'
import { enlaceComprobante } from '@/lib/comprobantes'
import { getContexto } from '@/lib/context'
import { UUID } from '@/lib/validar'

/** Abre un comprobante de seña de una reserva (`?n=0` es el primero, `?n=1` el segundo…): comprueba que el usuario la pueda ver y manda a un enlace que vence en 5 minutos. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getContexto()
  const { id } = await params
  const no = () => new NextResponse('No se encontró el comprobante', { status: 404 })
  if (ctx.esMarketing || !UUID.test(id)) return no()
  const n = Number(new URL(req.url).searchParams.get('n') ?? 0)
  if (!Number.isInteger(n) || n < 0 || n > 4) return no()
  // la lee con la sesión del usuario: las reglas de la base ya limitan por negocio y por sede
  const { data } = await ctx.supabase.from('reservas').select('comprobantes').eq('id', id).eq('negocio_id', ctx.negocio.id).maybeSingle()
  const path = ((data?.comprobantes as string[] | null) ?? [])[n]
  const url = path ? await enlaceComprobante(path, ctx.negocio.id) : null
  return url ? NextResponse.redirect(url, { headers: { 'Cache-Control': 'no-store' } }) : no()
}
