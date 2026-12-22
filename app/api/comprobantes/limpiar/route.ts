import { timingSafeEqual } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { limpiarComprobantesVencidos } from '@/lib/comprobantes'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60
const SIN_CACHE = { 'Cache-Control': 'no-store' }

function secretoValido(recibido: string | null): boolean {
  const esperado = process.env.PUSH_WEBHOOK_SECRET
  if (!esperado || !recibido) return false
  const a = Buffer.from(recibido), b = Buffer.from(esperado)
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * Lo llama todos los días la base (pg_cron → pg_net) con el mismo secreto compartido que usa /api/push/evento.
 * Borra los archivos de los comprobantes de las reservas cuya fecha pasó hace más de 7 días.
 */
export async function POST(req: NextRequest) {
  if (!process.env.PUSH_WEBHOOK_SECRET) return NextResponse.json({ error: 'sin_configurar' }, { status: 503, headers: SIN_CACHE })
  if (!secretoValido(req.headers.get('x-push-secret'))) return NextResponse.json({ error: 'no_autorizado' }, { status: 401, headers: SIN_CACHE })
  try {
    return NextResponse.json(await limpiarComprobantesVencidos(), { headers: SIN_CACHE })
  } catch (e) {
    console.error('limpiar comprobantes', e)
    return NextResponse.json({ error: 'fallo' }, { status: 500, headers: SIN_CACHE })
  }
}
