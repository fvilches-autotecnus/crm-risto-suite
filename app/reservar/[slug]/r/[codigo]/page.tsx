import type { Metadata } from 'next'
import GestionarReserva, { type InfoReserva } from '@/components/gestionar-reserva'
import { formatoHoraDe, hoyEn } from '@/lib/fechas'
import { estiloFuente } from '@/lib/fuentes-marca'
import { varianteDe } from '@/lib/idioma'
import { iconosMarca, origenCrm, urlAbsoluta, variablesMarca, type Marca } from '@/lib/marca'
import { marcaDeReserva } from '@/lib/sitio-reservas'
import { createAdminClient } from '@/lib/supabase/server'
import { cargarPorTurno } from '@/lib/turnos-servidor'
import { turnoDe } from '@/lib/turnos-web'

// Página del link de una reserva: ver, cancelar o modificar, con la marca del local. No se guarda en caché (depende del código) y no se indexa.
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ slug: string; codigo: string }> }

async function cargar(slug: string, codigo: string) {
  if (!/^[a-z0-9-]{2,49}$/.test(slug)) return { info: null, sitio: null }
  let info: (InfoReserva & { ok: boolean }) | null = null
  if (/^[a-z0-9]{6,20}$/i.test(codigo)) {
    const { data } = await createAdminClient().rpc('web_reserva_info', { p: { negocio: slug, codigo } })
    info = data as (InfoReserva & { ok: boolean }) | null
    if (!info?.ok) info = null
  }
  return { info, sitio: await marcaDeReserva(slug, info?.reserva.sede_id ?? null) }
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug, codigo } = await params
  const { info, sitio } = await cargar(slug, codigo)
  const iconos = sitio ? iconosMarca(sitio.marca, slug) : undefined
  return { title: info ? `Tu reserva · ${info.negocio}` : 'Tu reserva', robots: { index: false, follow: false }, ...(iconos ? { icons: iconos } : {}) }
}

export default async function ReservaPage({ params }: Params) {
  const { slug, codigo } = await params
  const { info, sitio } = await cargar(slug, codigo)
  const vars = sitio ? variablesMarca(sitio.marca) : null
  // direcciones completas: la página también se abre desde reservas.ristosuite.app. Sin video de portada: acá se entra a gestionar, no a mirar.
  const marca: Marca | undefined = sitio ? { ...sitio.marca, logo_url: urlAbsoluta(sitio.marca.logo_url), ornamento_url: urlAbsoluta(sitio.marca.ornamento_url), videos: null, video_poster: null } : undefined
  const conMarca = (hijos: React.ReactNode) => (
    <div style={estiloFuente(marca?.fuente)}>
      {vars && <style>{`:root{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';')}}`}</style>}
      {hijos}
    </div>
  )
  if (!info) return conMarca(
    <main className="mx-auto max-w-md space-y-3 px-4 py-16 text-center">
      {marca?.logo_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={marca.logo_url} alt="" className="mx-auto h-24 object-contain" />}
      <h1 className="text-xl font-bold">No encontramos esa reserva</h1>
      <p className="text-sm text-rs-muted">Revisá que el link esté completo. Si el problema sigue, escribinos por WhatsApp.</p>
    </main>,
  )
  const admin = createAdminClient()
  const [{ data: neg }, { data: cal }] = await Promise.all([admin.from('negocios').select('id, zona_horaria').eq('slug', slug).maybeSingle(), admin.rpc('web_calendario', { p: { negocio: slug } })])
  const { data: cfgWeb } = neg?.id ? await admin.from('reservas_web_config').select('ubicacion_automatica').eq('negocio_id', neg.id).maybeSingle() : { data: null }
  const porTurno = neg?.id ? await cargarPorTurno(admin, neg.id as string) : null
  if (porTurno) info.reserva.turno = turnoDe(porTurno, info.reserva)
  const cerr = ((cal as { cerrados?: Record<string, string[]> } | null)?.cerrados) ?? {}
  return conMarca(<GestionarReserva slug={slug} codigo={codigo} info={info} cerrados={cerr[info.reserva.sede_id ?? '*'] ?? cerr['*'] ?? []} hoy={hoyEn((neg?.zona_horaria as string | undefined) ?? undefined)} variante={varianteDe(neg?.zona_horaria as string | undefined)} formato={formatoHoraDe(neg?.zona_horaria as string | undefined)} ubicacionAutomatica={cfgWeb?.ubicacion_automatica === true} marca={marca} logoRisto={`${origenCrm()}/logo.jpeg`} />)
}
