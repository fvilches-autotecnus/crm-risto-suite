import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import DemoEscena from '@/components/demo-escena'
import { getContexto } from '@/lib/context'
import { SLUG_DEMO } from '@/lib/demo'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Demo · RistoSuite' }

/** Demo para reuniones: el CRM, el sitio de reservas, la carta y un chat de WhatsApp, en marcos de celular. Solo superadmin. */
export default async function DemoPage() {
  const ctx = await getContexto()
  if (!ctx.esSuperadmin) redirect('/')
  const demo = ctx.negocios.find((n) => n.slug === SLUG_DEMO)
  const origenes = ctx.negocios.filter((n) => n.slug !== SLUG_DEMO).map((n) => ({ id: n.id, nombre: n.nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  return <DemoEscena existe={!!demo} slug={SLUG_DEMO} nombre={demo?.nombre} origenes={origenes} />
}
