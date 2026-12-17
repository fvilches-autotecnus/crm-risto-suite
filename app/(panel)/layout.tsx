import Link from 'next/link'
import { botApagado, haySoloNumeros, leerSoloNumeros } from '@/lib/solo-numeros'
import { Suspense } from 'react'
import type { Metadata } from 'next'
import Image from 'next/image'
import { LogOut } from 'lucide-react'
import BarraProgreso from '@/components/barra-progreso'
import BotToggle from '@/components/bot-toggle'
import AvisosEnVivo from '@/components/avisos-en-vivo'
import AvisosPush from '@/components/avisos-push'
import { avisosDeUsuario } from '@/lib/push'
import { FeedbackProvider } from '@/components/feedback'
import Nav from '@/components/nav'
import NegocioSelect from '@/components/negocio-select'
import SedeSelect from '@/components/sede-select'
import { getContexto } from '@/lib/context'
import CampanaNotificaciones from '@/components/campana-notificaciones'
import { cargarNotificaciones } from '@/lib/notificaciones'
import { contarPausados } from '@/lib/pausados'
import { AvisoComandera, ComanderaProvider } from '@/components/comandera-auto'
import { ZonaProvider } from '@/components/zona'

/** App instalable (manifest, ícono de iPhone): para cualquier usuario del panel. Sin el manifest Chrome/Edge no ofrecen "Instalar" y en Mac no hay otra forma de instalarla. */
export async function generateMetadata(): Promise<Metadata> {
  return {
    manifest: '/manifest.webmanifest',
    appleWebApp: { capable: true, title: 'RistoSuite', statusBarStyle: 'black-translucent' },
    icons: { icon: process.env.VERCEL_ENV === 'production' ? 'https://crm.ristosuite.app/logo.jpeg' : '/logo.jpeg', apple: '/icons/apple-touch-icon.png' },
  }
}

/** La impresión automática de pedidos vive acá, en el layout, para que imprima desde cualquier pantalla del panel y no solo desde Pedidos. */
function ConImpresion({ activa, desde, negocio, negocioId, puedeEscribir, children }: { activa: boolean; desde: string | null; negocio: string; negocioId: string; puedeEscribir: boolean; children: React.ReactNode }) {
  if (!activa) return <>{children}</>
  return <ComanderaProvider key={negocioId} negocio={negocio} negocioId={negocioId} desdeInicial={desde} puedeEscribir={puedeEscribir}>{children}<AvisoComandera /></ComanderaProvider>
}

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getContexto()
  const apagado = ctx.tieneApagadoBot && botApagado(ctx.negocio)
  const exceptuados = apagado && haySoloNumeros(ctx.negocio.modulos)   // con el bot apagado, «Chats pausados» pasa a ser «Chats exceptuados»
  const lista = leerSoloNumeros(ctx.negocio.modulos).numeros
  const clavePush = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ''
  const [pausados, notificaciones, cfgImpresion, apagadosPush] = await Promise.all([
    ctx.puedeApagarBot ? contarPausados(ctx) : 0,   // chats que el bot dejó esperando a una persona
    ctx.esMarketing ? null : cargarNotificaciones(ctx),   // marketing no recibe avisos operativos
    ctx.modulosActivos.pedidos && !ctx.esMarketing ? ctx.supabase.from('pedidos_config').select('comandera_desde').eq('negocio_id', ctx.negocio.id).maybeSingle() : Promise.resolve(null),   // interruptor de la impresión automática
    avisosDeUsuario(ctx.userId, ctx.esSuperadmin, ctx.puedeAdministrar, ctx.negocios.map((n) => ({ id: n.id, nombre: n.nombre }))),   // avisos push: de qué negocios puede recibir y cuáles apagó (superadmin, dueños y administradores)
  ])
  const desdeImpresion = (cfgImpresion?.data?.comandera_desde as string | null | undefined) ?? null

  return (
    <FeedbackProvider>
      <ZonaProvider zona={ctx.negocio.zona_horaria}>
      <Suspense fallback={null}><BarraProgreso /></Suspense>
      {!ctx.esMarketing && <AvisosEnVivo negocioId={ctx.negocio.id} pedidos={ctx.modulosActivos.pedidos} sedes={Object.fromEntries(ctx.sedesTodas.map((s) => [s.id, s.nombre]))} />}
      <ConImpresion activa={!!ctx.modulosActivos.pedidos && !ctx.esMarketing} desde={desdeImpresion} negocio={ctx.negocio.nombre} negocioId={ctx.negocio.id} puedeEscribir={ctx.puedeEscribir}>
      <div className="min-h-screen">
        <header className="no-print sticky top-0 z-40 border-b border-rs-raised bg-rs-header/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-2">
              <Image src="/logo.jpeg" alt="Risto Suite" width={28} height={28} className="rounded-lg transition hover:rotate-6 hover:scale-110" />
              <span className="font-bold text-rs-lime">RistoSuite</span>
              <div className="order-last flex w-full items-center gap-2 sm:order-none sm:w-auto">
                {ctx.negocios.length > 1 ? (
                  <NegocioSelect negocios={ctx.negocios} actual={ctx.negocio.id} />
                ) : (
                  <span className="truncate rounded-full bg-rs-raised px-2.5 py-0.5 text-xs text-rs-lime">{ctx.negocio.nombre}</span>
                )}
                {ctx.sedes.length > 0 && <SedeSelect sedes={ctx.sedes} actual={ctx.sede?.id ?? null} />}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              {ctx.tieneApagadoBot && !ctx.esMarketing && <BotToggle activo={!apagado} puedeCambiar={ctx.puedeApagarBot} exceptuados={haySoloNumeros(ctx.negocio.modulos) ? lista.length : null} />}
              {apagadosPush && <AvisosPush negocios={apagadosPush.negocios} apagadosInicial={apagadosPush.apagados} clavePublica={clavePush} listo={!!clavePush} />}
              {notificaciones && <CampanaNotificaciones key={ctx.negocio.id} inicial={notificaciones} />}
              <span className="hidden text-sm font-semibold md:inline">{ctx.nombreUsuario}</span>
              <form action="/salir" method="post">
                <button className="btn btn-sm h-8 px-3"><LogOut size={14} /> Salir</button>
              </form>
            </div>
          </div>
          <Nav esSuperadmin={ctx.esSuperadmin} soloAnalitica={ctx.esMarketing} soloDemo={ctx.esDemo} pausados={exceptuados ? 0 : pausados} exceptuados={exceptuados} modulos={{ ...ctx.modulosActivos, programacion: ctx.modulosActivos.reservas && ctx.puedeAdministrar, pausados: ctx.puedeApagarBot, conexion: ctx.puedeReconectar }} />
        </header>
        {apagado && !ctx.esMarketing && (
          <div role="status" className="animate-fade-in border-b border-rs-danger/30 bg-rs-danger/10 px-4 py-2 text-center text-sm text-rs-danger">
            {!exceptuados ? <>El bot está apagado: no responde ni registra los mensajes de WhatsApp. {ctx.puedeApagarBot ? 'Encendelo desde el botón de arriba.' : 'Pedile a un encargado que lo encienda.'}</>
              : <>El bot está apagado: {lista.length === 0 ? 'no le contesta a nadie.' : lista.length === 1 ? 'solo contesta a 1 chat exceptuado.' : `solo contesta a ${lista.length} chats exceptuados.`}{ctx.puedeApagarBot && <> <Link href="/pausados" className="font-semibold underline underline-offset-2">Ver chats exceptuados</Link></>}</>}
          </div>
        )}
        <main className="mx-auto max-w-[1280px] px-4 py-6">{children}</main>
      </div>
      </ConImpresion>
      </ZonaProvider>
    </FeedbackProvider>
  )
}
