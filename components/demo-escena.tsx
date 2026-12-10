'use client'

import Image from 'next/image'
import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { ImagePlus, LogOut, MonitorSmartphone, RefreshCw, RotateCcw, Smartphone, Tablet, UserRound } from 'lucide-react'
import DemoWhatsapp from '@/components/demo-whatsapp'
import DemoPaleta, { variablesPaleta, type PaletaCrm } from '@/components/demo-paleta'
import { configurarDemo, reiniciarDemo, subirImagenDemo } from '@/app/demo/actions'
import { PANTALLAS_DEMO } from '@/lib/demo'

type Dispositivo = 'celular' | 'ipad' | 'pc'
const DISPOSITIVOS: Record<Dispositivo, string> = { celular: 'Celular', ipad: 'iPad', pc: 'PC' }
/** Tamaño real con el que se dibuja el CRM en cada aparato (después se achica al marco). */
const MEDIDAS = { ipad: { w: 1024, h: 768 }, pc: { w: 1440, h: 900 } } as const
type Pantalla = 'whatsapp' | 'reservas' | 'pedidos' | 'crm'
const ETIQUETAS: Record<Pantalla, string> = { whatsapp: 'WhatsApp', reservas: 'Sitio de reservas', pedidos: 'Carta y pedidos', crm: 'CRM' }
const IZQUIERDA: Pantalla[] = ['whatsapp', 'reservas', 'pedidos']

/** Marco de celular. En un celular de verdad (pantalla chica) se muestra sin marco y a pantalla completa. */
function Telefono({ children, alto }: { children: React.ReactNode; alto?: number | null }) {
  return (
    <div style={alto ? { height: alto } : undefined} className="relative mx-auto h-[calc(100dvh-9.5rem)] w-full min-w-0 max-w-[430px] overflow-hidden bg-black sm:aspect-[390/844] sm:h-[max(740px,min(844px,calc(100dvh-9.5rem)))] sm:w-auto sm:max-w-none sm:rounded-[46px] sm:border-[10px] sm:border-[#1c1f14] sm:shadow-[0_30px_80px_-20px_rgba(0,0,0,.9),0_0_0_1px_rgba(200,230,43,.18)]">
      <div className="pointer-events-none absolute left-1/2 top-2 z-20 hidden h-5 w-24 -translate-x-1/2 rounded-full bg-black sm:block" aria-hidden />
      <div className="h-full w-full overflow-hidden bg-black sm:rounded-[34px] sm:pt-7">{children}</div>
    </div>
  )
}

/** Dibuja el contenido con su tamaño real y lo achica para que entre en el ancho del marco (así el CRM se ve como en una tablet o una pantalla de escritorio). */
function Escalado({ w, h, children }: { w: number; h: number; children: React.ReactNode }) {
  const caja = useRef<HTMLDivElement>(null)
  const [k, setK] = useState(0.6)
  useEffect(() => {
    const el = caja.current
    if (!el) return
    const medir = () => setK(el.clientWidth / w)
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [w])
  return (
    <div ref={caja} className="relative w-full overflow-hidden bg-black" style={{ aspectRatio: `${w} / ${h}` }}>
      <div style={{ width: w, height: h, transform: `scale(${k})`, transformOrigin: 'top left' }}>{children}</div>
    </div>
  )
}

/** `alto` = altura total del aparato en píxeles (para que todos los marcos de la pantalla midan lo mismo); el ancho sale de la proporción de la pantalla. */
function Ipad({ children, alto }: { children: React.ReactNode; alto?: number | null }) {
  return (
    <div style={alto ? { width: Math.round((alto - 24) * MEDIDAS.ipad.w / MEDIDAS.ipad.h + 24), maxWidth: '100%' } : undefined} className={'mx-auto rounded-[30px] border-[12px] border-[#1c1f14] bg-black shadow-[0_30px_80px_-20px_rgba(0,0,0,.9),0_0_0_1px_rgba(200,230,43,.18)] ' + (alto ? '' : 'w-[min(100%,820px)]')}>
      <div className="overflow-hidden rounded-[16px]"><Escalado w={MEDIDAS.ipad.w} h={MEDIDAS.ipad.h}>{children}</Escalado></div>
    </div>
  )
}

function Monitor({ children, alto }: { children: React.ReactNode; alto?: number | null }) {
  return (
    <div style={alto ? { width: Math.round((alto - 56) * MEDIDAS.pc.w / MEDIDAS.pc.h + 20), maxWidth: '100%' } : undefined} className={'mx-auto ' + (alto ? '' : 'w-[min(100%,1000px)]')}>
      <div className="rounded-[14px] border-[10px] border-b-[18px] border-[#1c1f14] bg-black shadow-[0_30px_80px_-20px_rgba(0,0,0,.9),0_0_0_1px_rgba(200,230,43,.18)]">
        <div className="overflow-hidden rounded-[4px]"><Escalado w={MEDIDAS.pc.w} h={MEDIDAS.pc.h}>{children}</Escalado></div>
      </div>
      <div className="mx-auto h-5 w-24 bg-gradient-to-b from-[#2a2e1f] to-[#14170d]" aria-hidden />
      <div className="mx-auto h-2 w-56 rounded-b-xl bg-[#1c1f14]" aria-hidden />
    </div>
  )
}

/** Achica una imagen en el navegador (lado mayor `max`; con `cuadrada` la recorta al centro) y devuelve el archivo para subir o una dirección de datos para guardar. */
async function achicar(archivo: File, max: number, cuadrada: boolean): Promise<Blob> {
  const bmp = await createImageBitmap(archivo)
  const lado = cuadrada ? Math.min(bmp.width, bmp.height) : 0
  const k = cuadrada ? Math.min(1, max / lado) : Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round((cuadrada ? lado : bmp.width) * k); c.height = Math.round((cuadrada ? lado : bmp.height) * k)
  const g = c.getContext('2d')!
  if (cuadrada) g.drawImage(bmp, (bmp.width - lado) / 2, (bmp.height - lado) / 2, lado, lado, 0, 0, c.width, c.height)
  else g.drawImage(bmp, 0, 0, c.width, c.height)
  const png = archivo.type === 'image/png' && !cuadrada
  return await new Promise<Blob>((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error('imagen'))), png ? 'image/png' : 'image/jpeg', 0.88))
}
const aDatos = (b: Blob) => new Promise<string>((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => mal(r.error); r.readAsDataURL(b) })
const guardado = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const guardar = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* sin almacenamiento: queda solo en esta pantalla */ } }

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
export default function DemoEscena({ existe, slug, nombre: nombreInicial = 'Demo Resto', origenes, mesasInicial = false, imagenInicial = null, soloDemo = false }: { existe: boolean; slug: string; nombre?: string; origenes: { id: string; nombre: string }[]; mesasInicial?: boolean; imagenInicial?: string | null; soloDemo?: boolean }) {
  const [hay, setHay] = useState(existe)
  const [nombre, setNombre] = useState(nombreInicial)   // cómo se llama el negocio de la demo (el real elegido, con « (demo)», o «Demo Resto»)
  const [origen, setOrigen] = useState('')   // negocio real del que se copia el aspecto; vacío = «Demo restaurante»
  const [dos, setDos] = useState(true)
  const [disp, setDisp] = useState<Dispositivo>('celular')   // aparato donde se muestra el CRM (la segunda pantalla)
  const [mesas, setMesas] = useState(mesasInicial)   // el sitio de reservas deja elegir mesa en el plano
  const [imagen, setImagen] = useState<string | null>(imagenInicial)   // imagen del sitio de reservas (y de la tarjeta de «reserva confirmada»)
  const [nombreIn, setNombreIn] = useState(nombreInicial)   // lo que se está escribiendo en «Nombre del negocio» (se guarda al salir del campo)
  const [foto, setFoto] = useState<string | null>(null)   // foto de perfil del WhatsApp del local (solo se guarda en este navegador)
  const [paleta, setPaleta] = useState<PaletaCrm | null>(null)
  const [izq, setIzq] = useState<Pantalla>('whatsapp')
  const [uno, setUno] = useState<Pantalla>('whatsapp')
  const [ruta, setRuta] = useState('/reservas')
  const [version, setVersion] = useState(0)   // cambia al reiniciar: vuelve a cargar todas las pantallas
  const [visitadas, setVisitadas] = useState<Set<string>>(() => new Set(['whatsapp', 'crm']))
  const [aviso, setAviso] = useState<string | null>(null)
  const [confirmar, setConfirmar] = useState(false)
  const [ocupado, empezar] = useTransition()
  const crm = useRef<HTMLIFrameElement>(null)
  // Con dos pantallas, el celular y el iPad/PC miden lo mismo de alto (y quedan alineados): el alto sale de lo que entra a lo alto de la ventana y de lo ancho de la fila
  const fila = useRef<HTMLDivElement>(null)
  const [alto, setAlto] = useState<number | null>(null)
  useEffect(() => {
    const el = fila.current
    if (!dos || !hay || !el) { setAlto(null); return }
    const medir = () => {
      if (window.innerWidth < 640) { setAlto(null); return }
      const hueco = el.clientWidth - 64   // lo que queda sin la separación entre los dos aparatos
      const ancho = disp === 'ipad' ? (hueco - 2.7) / 1.795 : disp === 'pc' ? (hueco + 58.9) / 2.062 : Infinity   // alto con el que entran uno al lado del otro: celular + aparato
      setAlto(Math.round(Math.max(520, Math.min(844, window.innerHeight - 200, ancho))))
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    window.addEventListener('resize', medir)
    return () => { ro.disconnect(); window.removeEventListener('resize', medir) }
  }, [dos, hay, disp])
  const [rutaSitio, setRutaSitio] = useState(`/reservar/${slug}`)   // lo que muestra el celular del sitio de reservas (el sitio, o «Tu reserva» desde un link del chat)
  const [rutaCarta, setRutaCarta] = useState(`/carta/${slug}`)   // lo que muestra el celular de la carta
  const [sinLeer, setSinLeer] = useState(false)   // llegó un aviso al chat mientras se miraba otra pantalla
  const [versionCarta, setVersionCarta] = useState(0)
  const [versionSitio, setVersionSitio] = useState(0)   // cada vez que se abre un link del chat, el sitio se carga de nuevo
  const [desdeSitio, setDesdeSitio] = useState<{ id: number; texto: string; que: 'reserva' | 'pedido' } | null>(null)   // el mensaje de WhatsApp con el que el cliente termina la reserva en el sitio

  useEffect(() => { if (window.innerWidth < 900) setDos(false) }, [])
  useEffect(() => {
    setFoto(guardado('rs-demo-foto'))
    const d = guardado('rs-demo-disp'); if (d === 'ipad' || d === 'pc') setDisp(d)
    try { const p = JSON.parse(guardado('rs-demo-paleta') ?? 'null'); if (p && typeof p === 'object') setPaleta({ fondo: typeof p.fondo === 'string' ? p.fondo : null, acento: typeof p.acento === 'string' ? p.acento : null }) } catch { /* sin paleta guardada */ }
  }, [])
  // El «Último paso» del sitio (dentro del celular) no abre WhatsApp: le pasa el mensaje a este chat, que lo muestra y responde.
  useEffect(() => {
    const alRecibir = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return
      const d = e.data as { tipo?: string; texto?: unknown; que?: unknown } | null
      if (d?.tipo !== 'rs-demo-whatsapp' || typeof d.texto !== 'string' || !d.texto) return
      setDesdeSitio({ id: Date.now(), texto: d.texto.slice(0, 2000), que: d.que === 'pedido' ? 'pedido' : 'reserva' })
      setVisitadas((v) => new Set(v).add('whatsapp'))
      setIzq('whatsapp'); setUno('whatsapp')
    }
    window.addEventListener('message', alRecibir)
    return () => window.removeEventListener('message', alRecibir)
  }, [])
  useEffect(() => { if (!confirmar) return; const t = setTimeout(() => setConfirmar(false), 4000); return () => clearTimeout(t) }, [confirmar])

  const mostrar = (p: Pantalla) => (dos ? (p === 'crm' ? true : p === izq) : p === uno)
  const ir = (p: Pantalla, lado: 'izq' | 'uno') => { if (p === 'whatsapp') setSinLeer(false); setVisitadas((v) => new Set(v).add(p)); if (lado === 'izq') setIzq(p); else setUno(p) }

  /** Un link del chat: abre esa pantalla del sitio de reservas en el celular (solo direcciones del propio sitio). */
  const abrirEnlace = useCallback((ruta: string) => {
    if (/^\/reservar\/[a-z0-9-]+(\/r\/[A-Za-z0-9]+)?$/i.test(ruta)) {
      setRutaSitio(ruta); setVersionSitio((v) => v + 1)
      setVisitadas((v) => new Set(v).add('reservas'))
      setIzq('reservas'); setUno('reservas')
    } else if (/^\/carta\/[a-z0-9-]+(\/pedido)?(\?[A-Za-z0-9=&._%-]*)?$/i.test(ruta)) {
      setRutaCarta(ruta); setVersionCarta((v) => v + 1)
      setVisitadas((v) => new Set(v).add('pedidos'))
      setIzq('pedidos'); setUno('pedidos')
    }
  }, [])

  /** Vuelve a cargar el CRM en la pantalla donde estaba (algo se acaba de crear desde WhatsApp). */
  const refrescarCrm = useCallback(() => { try { crm.current?.contentWindow?.location.reload() } catch { setVersion((v) => v + 1) } }, [])

  /** Algo se creó desde WhatsApp: el CRM muestra la pantalla donde se ve (todas las reservas, o los pedidos). */
  const alCrear = useCallback((que: 'reserva' | 'pedido' | 'consulta') => {
    const destino = que === 'reserva' ? '/reservas?rango=todas' : que === 'pedido' ? '/pedidos' : '/consultas'
    setVisitadas((v) => new Set(v).add('crm'))
    if (destino === ruta) refrescarCrm(); else setRuta(destino)
  }, [ruta, refrescarCrm])

  // Colores del CRM de la demo: se ponen como variables CSS en el documento del CRM (mismo origen) y se vuelven a poner cada vez que el CRM se carga de nuevo.
  const varsPuestas = useRef<string[]>([])
  const paletaRef = useRef(paleta)
  const pintarCrm = useCallback(() => {
    const el = crm.current?.contentDocument?.documentElement
    if (!el) return
    varsPuestas.current.forEach((k) => el.style.removeProperty(k))
    const v = variablesPaleta(paletaRef.current)
    varsPuestas.current = v ? Object.keys(v) : []
    if (v) for (const [k, val] of Object.entries(v)) el.style.setProperty(k, val)
  }, [])
  useEffect(() => { paletaRef.current = paleta; pintarCrm() }, [paleta, pintarCrm])
  const cambiarPaleta = (p: PaletaCrm | null) => { setPaleta(p); guardar('rs-demo-paleta', p ? JSON.stringify(p) : null) }
  const cambiarDisp = (d: Dispositivo) => { setDisp(d); guardar('rs-demo-disp', d); setVisitadas((v) => new Set(v).add('crm')) }

  /** Reservar eligiendo mesa: enciende el módulo Salón con un plano de ejemplo y el sitio de reservas muestra el plano. */
  function alternarMesas() {
    empezar(async () => {
      const r = await configurarDemo({ mesas: !mesas })
      if (!r.ok) { setAviso(r.error ?? 'No se pudo cambiar.'); return }
      setMesas((m) => !m); setVersionSitio((v) => v + 1); setVersion((v) => v + 1)
      setAviso(!mesas ? 'Ahora el sitio de reservas deja elegir mesa en el plano (y el CRM tiene la pantalla Salón).' : 'El sitio de reservas vuelve a asignar la mesa en el local.')
    })
  }
  async function elegirFoto(f: File | undefined) {
    if (!f) return
    try { const d = await aDatos(await achicar(f, 160, true)); setFoto(d); guardar('rs-demo-foto', d) } catch { setAviso('No se pudo leer esa imagen.') }
  }
  /** Cambia el nombre del negocio de la demo: es el del WhatsApp del chat y el título del sitio de reservas. */
  function guardarNombre() {
    const n = nombreIn.replace(/\s+/g, ' ').trim()
    if (!n || n === nombre) { setNombreIn(nombre); return }
    empezar(async () => {
      const r = await configurarDemo({ nombre: n })
      if (!r.ok) { setAviso(r.error ?? 'No se pudo cambiar el nombre.'); setNombreIn(nombre); return }
      setNombre(n); setNombreIn(n); guardar('rs-demo-nombre-wa', n)
      setVersionSitio((v) => v + 1); setVersionCarta((v) => v + 1); refrescarCrm()
      setAviso(`El negocio ahora se llama «${n}»: se ve en el WhatsApp, en el sitio de reservas y en el CRM (las conversaciones nuevas del chat ya lo usan).`)
    })
  }
  function elegirImagen(f: File | undefined) {
    if (!f) return
    empezar(async () => {
      try {
        const fd = new FormData(); fd.set('archivo', new File([await achicar(f, 640, false)], 'imagen', { type: f.type === 'image/png' ? 'image/png' : 'image/jpeg' }))
        const r = await subirImagenDemo(fd)
        if (!r.ok) { setAviso(r.error); return }
        setImagen(r.url); setVersionSitio((v) => v + 1); setAviso('Imagen cargada: se ve en el sitio de reservas y en la tarjeta de «reserva confirmada» del chat.')
      } catch { setAviso('No se pudo leer esa imagen.') }
    })
  }

  function reiniciar() {
    setConfirmar(false); setAviso(null)
    empezar(async () => {
      const r = await reiniciarDemo(origen || null)
      if (!r.ok) { setAviso(r.error); return }
      const pers = guardado('rs-demo-nombre-wa')   // el nombre que se eligió (si hay uno) también se vuelve a aplicar
      if (mesas || imagen || pers) await configurarDemo({ ...(mesas ? { mesas: true } : {}), ...(imagen ? { imagenUrl: imagen } : {}), ...(pers ? { nombre: pers } : {}) })   // lo elegido para la demo se vuelve a aplicar
      setHay(true); setNombre(pers || r.datos.nombre); setNombreIn(pers || r.datos.nombre); setVersion((v) => v + 1)
      setAviso(`Demo lista: ${r.datos.reservas} reservas y ${r.datos.pedidos} pedidos de ejemplo${origen ? `, con el aspecto de ${origenes.find((o) => o.id === origen)?.nombre ?? 'ese negocio'}` : ''}.`)
    })
  }

  const src = {
    reservas: rutaSitio,
    pedidos: rutaCarta,
    crm: `/demo/entrar?ir=${encodeURIComponent(ruta)}`,
  }
  const marco = (clave: Pantalla, titulo: string, url: string, ref?: React.Ref<HTMLIFrameElement>, extra = 0) => visitadas.has(clave) && (
    <div key={clave + version + '-' + extra} className={mostrar(clave) ? 'h-full' : 'hidden'}>
      <iframe ref={ref} src={url} title={titulo} onLoad={clave === 'crm' ? pintarCrm : undefined} className="h-full w-full border-0 bg-white" />
    </div>
  )
  const whatsapp = <div key={'wa' + version} className={mostrar('whatsapp') ? 'h-full' : 'hidden'}><DemoWhatsapp nombre={nombre} foto={foto} imagenTarjeta={imagen} alCrear={alCrear} alAbrirEnlace={abrirEnlace} alAviso={() => { if (!mostrar('whatsapp')) setSinLeer(true) }} desdeSitio={desdeSitio} /></div>
  const sitio = marco('reservas', 'Sitio de reservas', src.reservas, undefined, versionSitio)
  const carta = marco('pedidos', 'Carta y pedidos', src.pedidos, undefined, versionCarta)
  const panel = marco('crm', 'CRM', src.crm, crm)
  const chipsCrm = (
    <Pestanas valor={ruta.split('?')[0]} opciones={PANTALLAS_DEMO.map((p) => p.ruta)} etiqueta={(r) => PANTALLAS_DEMO.find((p) => p.ruta === r)?.etiqueta ?? r} onCambio={(r) => { setRuta(r === ruta.split('?')[0] ? ruta : r); setVisitadas((v) => new Set(v).add('crm')); if (!dos) setUno('crm') }} />
  )

  const selectorOrigen = origenes.length > 0 && (
    <label className="flex items-center gap-1.5 text-xs text-rs-muted">
      <span className="hidden sm:inline">Aspecto de</span>
      <select value={origen} onChange={(e) => { setOrigen(e.target.value); setConfirmar(false) }} disabled={ocupado} aria-label="Negocio del que se copia el aspecto"
        className="h-8 max-w-[11rem] rounded-rs border border-rs-control bg-rs-card px-2 text-[13px] text-rs-text">
        <option value="">Demo restaurante</option>
        {origenes.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
      </select>
    </label>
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
          {hay && selectorOrigen}
          {hay && (confirmar ? (
            <button onClick={reiniciar} disabled={ocupado} className="btn btn-sm btn-danger h-8 px-3"><RotateCcw size={14} />Sí, reiniciar</button>
          ) : (
            <button onClick={() => setConfirmar(true)} disabled={ocupado} className="btn btn-sm h-8 px-3" title="Borra lo cargado en la demo y vuelve a empezar (con el aspecto elegido)"><RotateCcw size={14} />{ocupado ? 'Preparando…' : 'Reiniciar datos'}</button>
          ))}
          {hay && <button onClick={refrescarCrm} className="btn btn-sm h-8 px-3" title="Vuelve a cargar el CRM"><RefreshCw size={14} />Actualizar CRM</button>}
          {soloDemo
            ? <form action="/salir" method="post"><button className="btn btn-sm h-8 px-3"><LogOut size={14} />Cerrar sesión</button></form>
            : <a href="/demo/salir" className="btn btn-sm h-8 px-3"><LogOut size={14} />Salir de la demo</a>}
        </div>
      </header>
      {hay && (
        <div className="mx-auto mb-4 flex max-w-[1100px] flex-wrap items-center justify-center gap-2" aria-label="Personalizar la demo">
          <button type="button" role="switch" aria-checked={mesas} onClick={alternarMesas} disabled={ocupado} className={'btn btn-sm h-8 px-3 ' + (mesas ? 'border-rs-lime text-rs-lime' : '')} title="El sitio de reservas muestra el plano y el cliente elige su mesa">
            <span className={'inline-block h-2 w-2 rounded-full ' + (mesas ? 'bg-rs-lime' : 'bg-rs-muted')} aria-hidden />Reservar eligiendo mesa
          </button>
          <label className="flex items-center gap-1.5 text-xs text-rs-muted" title="El nombre del local: se ve en el WhatsApp del chat y como título del sitio de reservas">
            <span>Nombre del negocio</span>
            <input value={nombreIn} onChange={(e) => setNombreIn(e.target.value.slice(0, 40))} onBlur={guardarNombre} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} disabled={ocupado} maxLength={40} aria-label="Nombre del negocio (WhatsApp y sitio de reservas)" className="h-8 w-40 rounded-rs border border-rs-control bg-rs-card px-2 text-[13px] text-rs-text placeholder:text-rs-muted/70" />
          </label>
          <label className="btn btn-sm h-8 cursor-pointer px-3" title="Foto de perfil del WhatsApp del local (se guarda en este navegador)">
            <UserRound size={14} />{foto ? 'Cambiar foto de WhatsApp' : 'Foto de WhatsApp'}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { void elegirFoto(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          <label className={'btn btn-sm h-8 cursor-pointer px-3 ' + (ocupado ? 'pointer-events-none opacity-60' : '')} title="Imagen del sitio de reservas: también sale en la tarjeta de «reserva confirmada» del chat">
            <ImagePlus size={14} />{imagen ? 'Cambiar imagen del sitio' : 'Imagen del sitio de reservas'}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { elegirImagen(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          <DemoPaleta valor={paleta} onCambio={cambiarPaleta} />
        </div>
      )}
      {aviso && <p role="status" className="mx-auto mb-3 max-w-[1100px] rounded-rs border border-rs-border bg-rs-card px-3 py-2 text-center text-sm text-rs-muted">{aviso}</p>}

      {!hay ? (
        <div className="card mx-auto mt-10 max-w-md space-y-3 p-6 text-center">
          <h1 className="text-lg font-semibold">Todavía no hay una demo preparada</h1>
          <p className="text-sm text-rs-muted">Se crea un restaurante ficticio con reservas, pedidos, clientes y reseñas inventados; puede tener el aspecto (carta, horarios, marca) de uno de tus negocios. Lo que se cargue en la demo queda solo en la demo: no toca ningún negocio real ni manda mensajes.</p>
          <div className="flex justify-center">{selectorOrigen}</div>
          <button onClick={reiniciar} disabled={ocupado} className="btn btn-primary mx-auto">{ocupado ? 'Preparando…' : 'Preparar la demo'}</button>
        </div>
      ) : dos ? (
        <div ref={fila} className={'mx-auto flex flex-wrap items-end justify-center gap-x-12 gap-y-8 ' + (disp === 'celular' ? 'max-w-[1100px]' : 'max-w-[1500px]')}>
          <div className="space-y-3">
            <Pestanas valor={izq} opciones={IZQUIERDA} etiqueta={(p) => ETIQUETAS[p] + (p === 'whatsapp' && sinLeer ? ' •' : '')} onCambio={(p) => ir(p, 'izq')} />
            <Telefono alto={alto}>{whatsapp}{sitio}{carta}</Telefono>
          </div>
          <div className={'space-y-3 ' + (disp === 'celular' ? '' : 'min-w-0 flex-1 basis-[460px]')}>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
              <Pestanas valor={disp} opciones={['celular', 'ipad', 'pc'] as Dispositivo[]} etiqueta={(d) => DISPOSITIVOS[d]} onCambio={cambiarDisp} />
            </div>
            {chipsCrm}
            {disp === 'celular' ? <Telefono alto={alto}>{panel}</Telefono> : disp === 'ipad' ? <Ipad alto={alto}>{panel}</Ipad> : <Monitor alto={alto}>{panel}</Monitor>}
          </div>
        </div>
      ) : (
        <div className="mx-auto max-w-[430px] space-y-3">
          <Pestanas valor={uno} opciones={['whatsapp', 'reservas', 'pedidos', 'crm'] as Pantalla[]} etiqueta={(p) => ETIQUETAS[p] + (p === 'whatsapp' && sinLeer ? ' •' : '')} onCambio={(p) => ir(p, 'uno')} />
          {uno === 'crm' && chipsCrm}
          <Telefono>{whatsapp}{sitio}{carta}{panel}</Telefono>
        </div>
      )}
    </div>
  )
}
