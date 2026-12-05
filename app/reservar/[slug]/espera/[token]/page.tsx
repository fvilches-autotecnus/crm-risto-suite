// Link personal de la lista de espera: la persona confirma (o no) el lugar que se le guardó.
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import BotonesEspera from '@/components/espera-link'
import { traducir, varianteDe } from '@/lib/idioma'
import { urlAbsoluta, variablesMarca } from '@/lib/marca'
import { fechaHablada, textoVence, nombreDePila } from '@/lib/lista-espera'
import { resolverSitio } from '@/lib/sitio-reservas'
import { createAdminClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Tu lugar en la lista de espera', robots: { index: false, follow: false } }

interface Datos { ok: boolean; estado?: string; nombre?: string; fecha?: string; hora?: string; personas?: number; ubicacion?: string | null; vence?: string; hoy?: string }

export default async function Pagina({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params
  const sitio = await resolverSitio(slug)
  if (!sitio) notFound()
  const { data } = await createAdminClient().rpc('web_lista_espera_ver', { p: { negocio: sitio.negocio.slug, token } })
  const w = (data ?? { ok: false }) as Datos
  const tr = (t: string) => traducir(varianteDe(sitio.negocio.zona_horaria), t)
  const vars = variablesMarca(sitio.marca)
  const logo = urlAbsoluta(sitio.marca.logo_url)
  const aviso = (titulo: string, texto: string) => <div className="card space-y-1 p-4 text-center"><h2 className="font-bold">{titulo}</h2><p className="text-sm text-rs-muted">{texto}</p></div>
  return (
    <div className="min-h-screen">
      {vars && <style>{`:root{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';')}}`}</style>}
      <main className="mx-auto max-w-md space-y-4 px-4 py-8">
        {logo
          ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={logo} alt={sitio.nombre} className="mx-auto h-24 object-contain" />
          : <p className="text-center text-lg font-bold">{sitio.nombre}</p>}
        {!w.ok ? aviso('Este link no es válido', tr('Revisá que esté completo.'))
          : w.estado === 'avisada' ? (
            <>
              <h1 className="text-center text-xl font-bold">¡Se liberó un lugar, {nombreDePila(w.nombre!)}!</h1>
              <div className="card space-y-1 p-4 text-sm">
                <p><span className="text-rs-muted">Día:</span> <b>{fechaHablada(w.fecha!)}</b> · {w.hora}</p>
                <p><span className="text-rs-muted">Personas:</span> <b>{w.personas}</b>{w.ubicacion ? <> · <span className="text-rs-muted">Ubicación:</span> <b>{w.ubicacion}</b></> : null}</p>
              </div>
              <p className="text-center text-sm">Te lo guardamos hasta <b>{textoVence(w.vence!, w.hoy!)}</b>.</p>
              <BotonesEspera slug={slug} token={token} />
            </>
          )
          : w.estado === 'reservo' ? aviso('¡Listo, tu reserva quedó registrada!', `Te esperamos el ${fechaHablada(w.fecha!)} a las ${w.hora}: ${w.personas} ${w.personas === 1 ? 'persona' : 'personas'}.`)
          : w.estado === 'rechazo' ? aviso('Gracias por avisar', 'El lugar queda disponible para otra persona.')
          : aviso('Este link venció', tr('El lugar ya no está guardado. Podés revisar la disponibilidad en el sitio de reservas.'))}
        {w.estado !== 'avisada' && <Link href={`/reservar/${slug}`} className="btn w-full">Ir al sitio de reservas</Link>}
      </main>
    </div>
  )
}
