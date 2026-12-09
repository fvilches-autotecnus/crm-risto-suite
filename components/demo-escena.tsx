'use client'

import Image from 'next/image'
import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { LogOut, MonitorSmartphone, RefreshCw, RotateCcw, Smartphone, Tablet } from 'lucide-react'
import DemoWhatsapp from '@/components/demo-whatsapp'
import { reiniciarDemo } from '@/app/demo/actions'
import { PANTALLAS_DEMO } from '@/lib/demo'

type Pantalla = 'whatsapp' | 'reservas' | 'pedidos' | 'crm'
const ETIQUETAS: Record<Pantalla, string> = { whatsapp: 'WhatsApp', reservas: 'Sitio de reservas', pedidos: 'Carta y pedidos', crm: 'CRM' }
const IZQUIERDA: Pantalla[] = ['whatsapp', 'reservas', 'pedidos']

/** Marco de celular. En un celular de verdad (pantalla chica) se muestra sin marco y a pantalla completa. */
function Telefono({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative mx-auto h-[calc(100dvh-9.5rem)] w-full min-w-0 max-w-[430px] overflow-hidden bg-black sm:aspect-[390/844] sm:h-[max(740px,min(844px,calc(100dvh-9.5rem)))] sm:w-auto sm:max-w-none sm:rounded-[46px] sm:border-[10px] sm:border-[#1c1f14] sm:shadow-[0_30px_80px_-20px_rgba(0,0,0,.9),0_0_0_1px_rgba(200,230,43,.18)]">
      <div className="pointer-events-none absolute left-1/2 top-2 z-20 hidden h-5 w-24 -translate-x-1/2 rounded-full bg-black sm:block" aria-hidden />
      <div className="h-full w-full overflow-hidden bg-black sm:rounded-[34px] sm:pt-7">{children}</div>
    </div>
  )
}

function Pestanas<T extends string>({ valor, opciones, onCambio, etiqueta }: { valor: T; opciones: T[]; onCambio: (v: T) => void; etiqueta: (v: T) => string }) {
  return (
    <div className="flex flex-wrap justify-center gap-1.5">
      {opciones.map((o) => (
        <button key={o} onClick={() => onCambio(o)} aria-pressed={o === valor}
          className={'h-8 rounded-full border px-3 text-[13px] font-medium transition active:scale-[.97] ' + (o === valor ? 'border-transparent bg-rs-lime font-semibold text-rs-on-lime' : 'border-rs-control text-rs-muted hover:bg-rs-raised hover:text-rs-text')}>
          {etiqueta(o)}
        </button>
      ))}
    </div>
  )
}

/**
 * Pantalla de la demo: celulares con el chat de WhatsApp, el sitio de reservas, la carta y el CRM (todo sobre un negocio ficticio).
 * En una pantalla ancha muestra dos celulares lado a lado; en un celular, uno solo con pestañas.
 */
export default function DemoEscena({ existe, slug }: { existe: boolean; slug: string }) {
  const [hay, setHay] = useState(existe)
  const [dos, setDos] = useState(true)
  const [izq, setIzq] = useState<Pantalla>('whatsapp')
  const [uno, setUno] = useState<Pantalla>('whatsapp')
  const [ruta, setRuta] = useState('/reservas')
  const [version, setVersion] = useState(0)   // cambia al reiniciar: vuelve a cargar todas las pantallas
  const [visitadas, setVisitadas] = useState<Set<string>>(() => new Set(['whatsapp', 'crm']))
  const [aviso, setAviso] = useState<string | null>(null)
  const [confirmar, setConfirmar] = useState(false)
  const [ocupado, empezar] = useTransition()
  const crm = useRef<HTMLIFrameElement>(null)

  useEffect(() => { if (window.innerWidth < 900) setDos(false) }, [])
  useEffect(() => { if (!confirmar) return; const t = setTimeout(() => setConfirmar(false), 4000); return () => clearTimeout(t) }, [confirmar])

  const mostrar = (p: Pantalla) => (dos ? (p === 'crm' ? true : p === izq) : p === uno)
  const ir = (p: Pantalla, lado: 'izq' | 'uno') => { setVisitadas((v) => new Set(v).add(p)); if (lado === 'izq') setIzq(p); else setUno(p) }

  /** Vuelve a cargar el CRM en la pantalla donde estaba (algo se acaba de crear desde WhatsApp). */
  const refrescarCrm = useCallback(() => { try { crm.current?.contentWindow?.location.reload() } catch { setVersion((v) => v + 1) } }, [])

  function reiniciar() {
    setConfirmar(false); setAviso(null)
    empezar(async () => {
      const r = await reiniciarDemo()
      if (!r.ok) { setAviso(r.error); return }
      setHay(true); setVersion((v) => v + 1)
      setAviso(`Demo lista: ${r.datos.reservas} reservas y ${r.datos.pedidos} pedidos de ejemplo.`)
    })
  }

  const src = {
    reservas: `/reservar/${slug}`,
    pedidos: `/carta/${slug}`,
    crm: `/demo/entrar?ir=${encodeURIComponent(ruta)}`,
  }
  const marco = (clave: Pantalla, titulo: string, url: string, ref?: React.Ref<HTMLIFrameElement>) => visitadas.has(clave) && (
    <div key={clave + version} className={mostrar(clave) ? 'h-full' : 'hidden'}>
      <iframe ref={ref} src={url} title={titulo} className="h-full w-full border-0 bg-white" />
    </div>
  )
  const whatsapp = <div key={'wa' + version} className={mostrar('whatsapp') ? 'h-full' : 'hidden'}><DemoWhatsapp alCrear={refrescarCrm} /></div>
  const sitio = marco('reservas', 'Sitio de reservas', src.reservas)
  const carta = marco('pedidos', 'Carta y pedidos', src.pedidos)
  const panel = marco('crm', 'CRM', src.crm, crm)
  const chipsCrm = (
    <Pestanas valor={ruta} opciones={PANTALLAS_DEMO.map((p) => p.ruta)} etiqueta={(r) => PANTALLAS_DEMO.find((p) => p.ruta === r)?.etiqueta ?? r} onCambio={(r) => { setRuta(r); setVisitadas((v) => new Set(v).add('crm')); if (!dos) setUno('crm') }} />
  )

  return (
    <div className="min-h-dvh bg-rs-bg px-3 pb-6 text-rs-text">
      <header className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3">
        <div className="flex items-center gap-2.5">
          <Image src="/logo.jpeg" alt="Risto Suite" width={28} height={28} className="rounded-lg" />
          <span className="font-bold text-rs-lime">RistoSuite</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rs-raised px-2.5 py-0.5 text-xs text-rs-lime"><MonitorSmartphone size={13} aria-hidden />Demo</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hay && (
            <button onClick={() => setDos((d) => !d)} className="btn btn-sm hidden h-8 px-3 min-[900px]:inline-flex" title={dos ? 'Mostrar un solo celular' : 'Mostrar dos celulares'}>
              {dos ? <><Smartphone size={14} />Un celular</> : <><Tablet size={14} />Dos celulares</>}
            </button>
          )}
          {hay && (confirmar ? (
            <button onClick={reiniciar} disabled={ocupado} className="btn btn-sm btn-danger h-8 px-3"><RotateCcw size={14} />Sí, reiniciar</button>
          ) : (
            <button onClick={() => setConfirmar(true)} disabled={ocupado} className="btn btn-sm h-8 px-3" title="Borra lo cargado en la demo y vuelve a empezar"><RotateCcw size={14} />{ocupado ? 'Preparando…' : 'Reiniciar datos'}</button>
          ))}
          {hay && <button onClick={refrescarCrm} className="btn btn-sm h-8 px-3" title="Vuelve a cargar el CRM"><RefreshCw size={14} />Actualizar CRM</button>}
          <a href="/demo/salir" className="btn btn-sm h-8 px-3"><LogOut size={14} />Salir de la demo</a>
        </div>
      </header>
      {aviso && <p role="status" className="mx-auto mb-3 max-w-[1100px] rounded-rs border border-rs-border bg-rs-card px-3 py-2 text-center text-sm text-rs-muted">{aviso}</p>}

      {!hay ? (
        <div className="card mx-auto mt-10 max-w-md space-y-3 p-6 text-center">
          <h1 className="text-lg font-semibold">Todavía no hay una demo preparada</h1>
          <p className="text-sm text-rs-muted">Se crea un restaurante ficticio («Demo Resto») con reservas, carta, pedidos, clientes y reseñas inventados. No toca ningún negocio real ni manda mensajes.</p>
          <button onClick={reiniciar} disabled={ocupado} className="btn btn-primary mx-auto">{ocupado ? 'Preparando…' : 'Preparar la demo'}</button>
        </div>
      ) : dos ? (
        <div className="mx-auto flex max-w-[1100px] flex-wrap items-start justify-center gap-x-12 gap-y-8">
          <div className="space-y-3">
            <Pestanas valor={izq} opciones={IZQUIERDA} etiqueta={(p) => ETIQUETAS[p]} onCambio={(p) => ir(p, 'izq')} />
            <Telefono>{whatsapp}{sitio}{carta}</Telefono>
          </div>
          <div className="space-y-3">
            {chipsCrm}
            <Telefono>{panel}</Telefono>
          </div>
        </div>
      ) : (
        <div className="mx-auto max-w-[430px] space-y-3">
          <Pestanas valor={uno} opciones={['whatsapp', 'reservas', 'pedidos', 'crm'] as Pantalla[]} etiqueta={(p) => ETIQUETAS[p]} onCambio={(p) => ir(p, 'uno')} />
          {uno === 'crm' && chipsCrm}
          <Telefono>{whatsapp}{sitio}{carta}{panel}</Telefono>
        </div>
      )}
    </div>
  )
}
