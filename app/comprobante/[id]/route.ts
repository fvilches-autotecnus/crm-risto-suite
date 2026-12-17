import { NextResponse } from 'next/server'
import { enlaceComprobante } from '@/lib/comprobantes'
import { getContexto } from '@/lib/context'
import { UUID } from '@/lib/validar'

/** Abre el comprobante de seña de una reserva: comprueba que el usuario la pueda ver y manda a un enlace que vence en 5 minutos. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getContexto()
  const { id } = await params
  const no = () => new NextResponse('No se encontró el comprobante', { status: 404 })
  if (ctx.esMarketing || !UUID.test(id)) return no()
  // la lee con la sesión del usuario: las reglas de la base ya limitan por negocio y por sede
  const { data } = await ctx.supabase.from('reservas').select('comprobante_path').eq('id', id).eq('negocio_id', ctx.negocio.id).maybeSingle()
  const url = data?.comprobante_path ? await enlaceComprobante(data.comprobante_path as string, ctx.negocio.id) : null
  return url ? NextResponse.redirect(url, { headers: { 'Cache-Control': 'no-store' } }) : no()
}
