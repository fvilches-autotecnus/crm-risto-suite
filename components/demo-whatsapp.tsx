'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, CheckCheck, Mic, Phone, Send, Video } from 'lucide-react'
import { avisosDeEstado, confirmarPedidoDeSitio, confirmarReservaDeSitio, consultaDeChat, infoDeChat, type InfoLocal } from '@/app/demo/actions'

/** Un mensaje del guion. «cli» lo escribe el cliente (lo manda quien presenta con un toque); «bot» responde solo. */
interface Paso {
  de: 'cli' | 'bot'
  texto: string
  /** Al llegar este mensaje se guarda de verdad la consulta del cliente (el mensaje anterior) en el CRM de la demo. */
  efecto?: 'consulta'
  /** Después de este mensaje el chat espera a que el cliente termine en el sitio y «mande» el mensaje de WhatsApp. */
  espera?: 'sitio'
}

const menu = (nombre: string) => `¡Hola! 👋 Bienvenido/a a *${nombre}*. Soy el asistente virtual. ¿En qué te puedo ayudar?\n\n1️⃣ Reservar una mesa\n2️⃣ Ver la carta\n3️⃣ Hacer un pedido\n4️⃣ Horarios y ubicación\n5️⃣ Consultas o reclamos\n\nRespondé con el número de la opción.`

/** Como en un local real: el bot no toma los datos por chat, manda el link del sitio de reservas y la reserva se confirma con el mensaje que el cliente envía al final. */
const pasosReserva = (nombre: string): Paso[] => [
  { de: 'cli', texto: 'Hola' },
  { de: 'bot', texto: menu(nombre) },
  { de: 'cli', texto: '1' },
  { de: 'bot', texto: '¡Genial! 🙌 Para reservar, ingresá a este link, elegí el día, el horario y la cantidad de personas, y al final tocá *Enviar por WhatsApp* para confirmarla:\n\nhttps://reservas.ristosuite.app/reservar/demo', espera: 'sitio' },
]

/** Igual que la reserva: el bot manda el link de la carta, el cliente arma el pedido ahí (sin teléfono) y lo confirma con el mensaje de WhatsApp del final. */
const pasosPedido = (nombre: string): Paso[] => [
  { de: 'cli', texto: 'Hola' },
  { de: 'bot', texto: menu(nombre) },
  { de: 'cli', texto: '3' },
  { de: 'bot', texto: '¡Perfecto! 😋 Armá tu pedido en nuestra carta, elegí si lo retirás o te lo enviamos, y al final tocá *Confirmar por WhatsApp*:\n\nhttps://crm.ristosuite.app/carta/demo', espera: 'sitio' },
]

/** «Ver la carta»: el bot manda el link y el cliente la mira (se abre en el celular de la carta). */
const pasosCarta = (nombre: string): Paso[] => [
  { de: 'cli', texto: 'Hola' },
  { de: 'bot', texto: menu(nombre) },
  { de: 'cli', texto: '2' },
  { de: 'bot', texto: '¡Acá tenés nuestra carta! 😋 Mirala con calma y, si querés pedir, armá tu pedido desde ahí mismo:\n\nhttps://crm.ristosuite.app/carta/demo' },
]

/** «Horarios y ubicación»: respuesta fija del bot con los turnos y los sectores del local (lo que cada local carga en su configuración). */
const pasosInfo = (nombre: string, info: InfoLocal): Paso[] => [
  { de: 'cli', texto: 'Hola' },
  { de: 'bot', texto: menu(nombre) },
  { de: 'cli', texto: '4' },
  { de: 'bot', texto: ['🕒 *Horarios de reserva*', ...(info.turnos.length ? info.turnos.map((t) => `• ${t.nombre}: de ${t.desde} a ${t.hasta} hs`) : ['• Todos los días']), '', `📍 *Dónde estamos*\n${nombre}\n${info.direccion}`, ...(info.ubicaciones.length ? [`Podés elegir sentarte en: ${info.ubicaciones.join(' · ')}.`] : []), '', 'Para reservar, escribí *1* 😉'].join('\n') },
]

/** «Consultas o reclamos»: el bot pide el mensaje, lo guarda como consulta en el CRM y el equipo responde desde ahí. */
const pasosConsulta = (nombre: string): Paso[] => [
  { de: 'cli', texto: 'Hola' },
  { de: 'bot', texto: menu(nombre) },
  { de: 'cli', texto: '5' },
  { de: 'bot', texto: 'Contanos tu consulta o reclamo en un solo mensaje 📝 y se lo pasamos al equipo.' },
  { de: 'cli', texto: '¿Tienen opciones sin TACC?' },
  { de: 'bot', texto: '✅ ¡Gracias! Registramos tu consulta. El equipo te responde por acá apenas pueda.', efecto: 'consulta' },
]

const ESCENARIOS = [
  { id: 'reserva', titulo: '1 · Reservar una mesa', texto: 'El bot manda el link de reservas, el cliente reserva en el sitio y confirma por WhatsApp.' },
  { id: 'carta', titulo: '2 · Ver la carta', texto: 'El bot manda el link de la carta digital.' },
  { id: 'pedido', titulo: '3 · Hacer un pedido', texto: 'El bot manda la carta, el cliente arma el pedido ahí y lo confirma por WhatsApp.' },
  { id: 'info', titulo: '4 · Horarios y ubicación', texto: 'El bot responde con los horarios y los sectores del local.' },
  { id: 'consulta', titulo: '5 · Consultas o reclamos', texto: 'La consulta llega al CRM y la respuesta del equipo le vuelve al cliente.' },
] as const
type Escenario = (typeof ESCENARIOS)[number]['id']

interface Mensaje { de: 'cli' | 'bot' | 'aviso'; texto: string; hora: string; /** Tarjeta con imagen (la del sitio de reservas) arriba del texto. */ imagen?: string }

const hora = () => new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })

/** WhatsApp muestra *negrita* sin los asteriscos, y los links del propio sitio se pueden tocar (abren esa pantalla dentro del celular). */
function Texto({ t, alAbrir }: { t: string; alAbrir: (ruta: string) => void }) {
  return (
    <>
      {t.split(/(\*[^*]+\*|https?:\/\/\S+)/g).map((p, i) => {
        if (p.startsWith('*') && p.endsWith('*') && p.length > 2) return <strong key={i}>{p.slice(1, -1)}</strong>
        if (/^https?:\/\//.test(p)) {
          const link = p.replace(/[.,;:!?)]+$/, '')
          let ruta: string | null = null
          try { const u = new URL(link); if (/^\/(reservar|carta)\//.test(u.pathname)) ruta = u.pathname + u.search } catch { /* link raro: se muestra como texto */ }
          return (
            <span key={i}>
              {ruta ? <button type="button" onClick={() => alAbrir(ruta!)} className="break-all text-left text-[#027eb5] underline decoration-[#027eb5]/40 active:opacity-70">{link}</button> : <span className="break-all text-[#027eb5] underline">{link}</span>}
              {p.slice(link.length)}
            </span>
          )
        }
        return <span key={i}>{p}</span>
      })}
    </>
  )
}

/**
 * Chat de WhatsApp de la demo. Quien presenta toca «enviar» por el cliente y el bot contesta solo.
 *  · Reservar: el bot manda el link del sitio; el cliente reserva ahí y el «Último paso» se emula acá (el mensaje con el código llega al chat y el bot lo confirma como el bot real).
 *  · Pedir: igual, con el link de la carta; el mensaje final confirma el pedido como el bot real.
 * Después, cuando se cambia el estado de la reserva o del pedido en el CRM, llega el aviso al cliente. No manda ningún WhatsApp real.
 */
export default function DemoWhatsapp({ nombre, foto, imagenTarjeta, alCrear, alAbrirEnlace, alAviso, desdeSitio }: {
  nombre: string
  /** Foto de perfil del WhatsApp del local (dirección de datos) o null para la inicial del nombre. */
  foto: string | null
  /** Imagen del sitio de reservas: sale como tarjeta en el aviso de «reserva confirmada». */
  imagenTarjeta: string | null
  alCrear: (que: 'reserva' | 'pedido' | 'consulta') => void
  alAbrirEnlace: (ruta: string) => void
  /** Llegó un mensaje nuevo del local (por ejemplo, un aviso de cambio de estado): para marcar la pestaña si el chat no está a la vista. */
  alAviso: () => void
  desdeSitio: { id: number; texto: string; que: 'reserva' | 'pedido' } | null
}) {
  const [pasos, setPasos] = useState<Paso[] | null>(null)
  const [mensajes, setMensajes] = useState<Mensaje[]>([])
  const [paso, setPaso] = useState(0)   // índice del próximo mensaje del guion
  const [escribiendo, setEscribiendo] = useState(false)
  const [cargando, setCargando] = useState(false)
  const [esperandoSitio, setEsperandoSitio] = useState(false)   // el bot mandó el link y falta que el cliente reserve y «mande» el WhatsApp
  const [cerrado, setCerrado] = useState(false)   // la reserva ya se confirmó por el mensaje del sitio
  const [siguiendo, setSiguiendo] = useState(false)   // hay una reserva o un pedido para avisar cuando cambie de estado
  const lista = useRef<HTMLDivElement>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const seguir = useRef<{ reserva: number | null; pedido: number | null; consulta: string | null }>({ reserva: null, pedido: null, consulta: null })
  const vistos = useRef<{ reserva: string | null; pedido: string | null; consulta: string | null }>({ reserva: null, pedido: null, consulta: null })
  const alCrearRef = useRef(alCrear)
  const alAvisoRef = useRef(alAviso)
  const imagenRef = useRef(imagenTarjeta)
  useEffect(() => { imagenRef.current = imagenTarjeta }, [imagenTarjeta])
  useEffect(() => { alCrearRef.current = alCrear; alAvisoRef.current = alAviso }, [alCrear, alAviso])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  // Baja la conversación moviendo solo la lista de mensajes (scrollIntoView también movía la página de la demo y la dejaba corrida).
  useEffect(() => { lista.current?.scrollTo({ top: lista.current.scrollHeight, behavior: 'smooth' }) }, [mensajes, escribiendo])

  const esperar = (ms: number) => new Promise<void>((r) => { timers.current.push(setTimeout(r, ms)) })
  const agregar = (m: Mensaje) => setMensajes((l) => [...l, m])

  // Avisos de cambio de estado: mientras haya una reserva o un pedido de este chat, se mira cada tanto si el equipo cambió su estado en el CRM.
  useEffect(() => {
    if (!siguiendo) return
    let vivo = true, ocupado = false
    const id = setInterval(async () => {
      if (ocupado) return
      ocupado = true
      try {
        const r = await avisosDeEstado(seguir.current)
        if (!vivo) return
        for (const k of ['reserva', 'pedido', 'consulta'] as const) {
          const a = r[k]
          if (!a || a.estado === vistos.current[k]) continue
          vistos.current[k] = a.estado
          if (a.texto) { agregar({ de: 'bot', texto: a.texto, hora: hora(), ...(k === 'reserva' && a.estado === 'confirmada' && imagenRef.current ? { imagen: imagenRef.current } : {}) }); alAvisoRef.current() }
        }
      } finally { ocupado = false }
    }, 2500)
    return () => { vivo = false; clearInterval(id) }
  }, [siguiendo])

  /** Responde el bot con todos los mensajes seguidos del guion hasta el próximo del cliente. */
  async function responder(lista: readonly Paso[], desde: number) {
    let i = desde
    while (i < lista.length && lista[i].de === 'bot') {
      setEscribiendo(true)
      await esperar(900 + Math.min(lista[i].texto.length * 8, 1100))
      const p = lista[i]
      if (p.efecto === 'consulta') {
        const r = await consultaDeChat(lista[i - 1]?.texto ?? '')
        if (r.ok && r.id) { seguir.current = { ...seguir.current, consulta: r.id }; vistos.current.consulta = 'pendiente'; setSiguiendo(true); alCrearRef.current('consulta') }
      }
      setEscribiendo(false)
      agregar({ de: 'bot', texto: p.texto, hora: hora() })
      i += 1
      if (p.espera) { setEsperandoSitio(true); setPaso(lista.length); return }
      if (i < lista.length && lista[i].de === 'bot') await esperar(500)
    }
    setPaso(i)
    if (i >= lista.length && lista[lista.length - 1].efecto === 'consulta') {
      await esperar(700)
      agregar({ de: 'aviso', texto: '👆 Mirá el CRM: la consulta ya aparece en Consultas. Respondela (marcala como resuelta) y le llega la respuesta al cliente.', hora: hora() })
    }
  }

  /** El cliente terminó en el sitio y «mandó» el mensaje de WhatsApp: se muestra como suyo y el bot responde igual que el bot real (registra la reserva y le manda el link para gestionarla). */
  const ultimoSitio = useRef(0)
  useEffect(() => {
    if (!desdeSitio || desdeSitio.id === ultimoSitio.current) return
    ultimoSitio.current = desdeSitio.id
    const texto = desdeSitio.texto
    const que = desdeSitio.que
    setPasos((p) => p ?? (que === 'pedido' ? pasosPedido(nombre) : pasosReserva(nombre)))
    setEsperandoSitio(false); setCerrado(false)
    agregar({ de: 'cli', texto, hora: hora() })
    void (async () => {
      setEscribiendo(true)
      await esperar(1600)
      const r = que === 'pedido' ? await confirmarPedidoDeSitio(texto) : await confirmarReservaDeSitio(texto)
      setEscribiendo(false)
      agregar({ de: 'bot', texto: r.mensaje || (que === 'pedido' ? 'No pudimos confirmar el pedido. Probá de nuevo.' : 'No pudimos confirmar la reserva. Probá de nuevo.'), hora: hora() })
      if (r.ok) {
        if (r.numero) { seguir.current = { ...seguir.current, [que]: r.numero }; vistos.current[que] = que === 'pedido' ? 'nuevo' : 'nueva'; setSiguiendo(true) }
        alCrearRef.current(que)
        await esperar(700)
        agregar({ de: 'aviso', texto: que === 'pedido' ? '👆 Mirá el CRM: el pedido ya aparece ahí. Cambiale el estado y le llega el aviso al cliente.' : '👆 Mirá el CRM: la reserva ya aparece ahí. Confirmala y le llega el aviso al cliente.', hora: hora() })
      }
      setCerrado(true)
    })()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desdeSitio])

  function limpiar() {
    timers.current.forEach(clearTimeout); timers.current = []
    setMensajes([]); setPaso(0); setEscribiendo(false); setEsperandoSitio(false); setCerrado(false); setSiguiendo(false)
    seguir.current = { reserva: null, pedido: null, consulta: null }; vistos.current = { reserva: null, pedido: null, consulta: null }
  }
  async function empezar(id: Escenario) {
    limpiar()
    if (id === 'info') {
      setCargando(true)
      const info = await infoDeChat()
      setCargando(false)
      setPasos(pasosInfo(nombre, info))
      return
    }
    setPasos(({ reserva: pasosReserva, carta: pasosCarta, pedido: pasosPedido, consulta: pasosConsulta } as const)[id](nombre))
  }
  function reiniciar() { limpiar(); setPasos(null) }

  function enviar() {
    if (!pasos || escribiendo || paso >= pasos.length || pasos[paso].de !== 'cli') return
    agregar({ de: 'cli', texto: pasos[paso].texto, hora: hora() })
    setPaso(paso + 1)
    void responder(pasos, paso + 1)
  }

  const siguiente = pasos && paso < pasos.length && pasos[paso].de === 'cli' ? pasos[paso].texto : null
  const terminado = !!pasos && !escribiendo && !esperandoSitio && (cerrado || (paso >= pasos.length && !pasos.some((p) => p.espera)))

  return (
    <div className="flex h-full flex-col bg-[#efeae2] text-[#111b21]">
      {/* encabezado */}
      <div className="flex shrink-0 items-center gap-2 bg-[#008069] px-2 py-2 pt-3 text-white">
        <ArrowLeft size={20} aria-hidden />
        {foto
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={foto} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
          : <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/90 text-sm font-bold text-[#008069]">{nombre.charAt(0).toUpperCase()}</span>}
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[15px] font-semibold">{nombre}</p>
          <p className="text-[11px] text-white/80">{escribiendo ? 'escribiendo…' : 'en línea'}</p>
        </div>
        <Video size={20} aria-hidden /><Phone size={18} aria-hidden className="mx-1" />
      </div>

      {/* conversación */}
      <div ref={lista} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-3" style={{ backgroundImage: 'radial-gradient(rgba(0,0,0,.04) 1px, transparent 1px)', backgroundSize: '14px 14px' }}>
        {!pasos ? (
          <div className="mx-auto mt-6 max-w-[17rem] space-y-2.5">
            <p className="rounded-lg bg-[#fff3c4] px-3 py-2 text-center text-[11px] leading-snug text-[#54450d]">Demostración: conversación de ejemplo. No se envía ningún WhatsApp real.</p>
            <p className="pt-1 text-center text-sm font-semibold">¿Qué querés mostrar?</p>
            {ESCENARIOS.map((e) => (
              <button key={e.id} onClick={() => void empezar(e.id)} disabled={cargando} className="block w-full rounded-xl bg-white px-3.5 py-3 text-left shadow-sm transition hover:shadow active:scale-[.98] disabled:opacity-60">
                <span className="block text-sm font-semibold text-[#008069]">{e.titulo}</span>
                <span className="mt-0.5 block text-xs leading-snug text-[#54656f]">{e.texto}</span>
              </button>
            ))}
          </div>
        ) : (
          <>
            {mensajes.map((m, i) => m.de === 'aviso' ? (
              <p key={i} className="mx-auto my-2 w-fit max-w-[90%] rounded-lg bg-[#fff3c4] px-3 py-1.5 text-center text-xs text-[#54450d]">{m.texto}</p>
            ) : (
              <div key={i} className={'flex ' + (m.de === 'cli' ? 'justify-end' : 'justify-start')}>
                <div className={'max-w-[82%] animate-fade-in rounded-lg px-2.5 py-1.5 text-[14px] leading-snug shadow-[0_1px_0.5px_rgba(11,20,26,.13)] ' + (m.de === 'cli' ? 'rounded-tr-none bg-[#d9fdd3]' : 'rounded-tl-none bg-white')}>
                  {m.imagen
                    // eslint-disable-next-line @next/next/no-img-element
                    && <img src={m.imagen} alt="" className="-mx-1 -mt-0.5 mb-1.5 max-h-40 w-[calc(100%+0.5rem)] max-w-none rounded-md bg-[#f0f2f5] object-contain" />}
                  <p className="whitespace-pre-wrap break-words"><Texto t={m.texto} alAbrir={alAbrirEnlace} /></p>
                  <p className="mt-0.5 flex items-center justify-end gap-0.5 text-[10px] text-[#667781]">{m.hora}{m.de === 'cli' && <CheckCheck size={14} className="text-[#53bdeb]" aria-hidden />}</p>
                </div>
              </div>
            ))}
            {escribiendo && (
              <div className="flex justify-start"><div className="flex gap-1 rounded-lg rounded-tl-none bg-white px-3 py-2.5 shadow-sm" aria-label="escribiendo">
                {[0, 1, 2].map((n) => <span key={n} className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#8696a0]" style={{ animationDelay: `${n * 150}ms` }} />)}
              </div></div>
            )}
          </>
        )}
      </div>

      {/* barra de escritura: muestra lo que "escribe" el cliente y se manda con un toque */}
      <div className="shrink-0 bg-[#f0f2f5] px-2 py-2">
        {terminado ? (
          <div className="flex gap-2">
            <button onClick={reiniciar} className="flex-1 rounded-full bg-[#008069] px-3 py-2.5 text-sm font-medium text-white shadow-sm active:scale-[.98]">Otra conversación</button>
          </div>
        ) : (
          <div className="flex items-end gap-2">
            <div className="min-h-[2.5rem] flex-1 rounded-3xl bg-white px-3.5 py-2.5 text-[14px] leading-snug">
              {siguiente && !escribiendo ? siguiente : <span className="text-[#8696a0]">{esperandoSitio ? 'Esperando que el cliente termine en el link…' : pasos ? '' : 'Mensaje'}</span>}
            </div>
            <button onClick={enviar} disabled={!siguiente || escribiendo} aria-label="Enviar mensaje del cliente" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#00a884] text-white transition active:scale-95 disabled:opacity-50">
              {siguiente ? <Send size={18} aria-hidden /> : <Mic size={18} aria-hidden />}
            </button>
          </div>
        )}
        {esperandoSitio && <p className="mt-1 text-center text-[10px] text-[#667781]">Tocá el link del mensaje para abrirlo en el celular</p>}
        {siguiente && !escribiendo && <p className="mt-1 text-center text-[10px] text-[#667781]"><Check size={10} className="mr-0.5 inline" aria-hidden />Tocá enviar para mandar el mensaje del cliente</p>}
      </div>
    </div>
  )
}
