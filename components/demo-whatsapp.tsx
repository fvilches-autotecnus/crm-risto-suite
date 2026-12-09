'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, CheckCheck, Mic, Phone, Send, Video } from 'lucide-react'
import { pedidoDeChat, reservaDeChat, type ResultadoDemo } from '@/app/demo/actions'

/** Un mensaje del guion. «cli» lo escribe el cliente (lo manda quien presenta con un toque); «bot» responde solo. */
interface Paso {
  de: 'cli' | 'bot'
  /** Puede llevar {datos} que se completan con lo que devolvió el efecto (por ejemplo el número de reserva). */
  texto: string
  /** Al llegar este mensaje se crea de verdad la reserva o el pedido en el CRM de la demo. */
  efecto?: 'reserva' | 'pedido'
}

const RESERVA: Paso[] = [
  { de: 'cli', texto: 'Hola! Quiero reservar una mesa' },
  { de: 'bot', texto: '¡Hola! 👋 Bienvenido a *Demo Resto*. Soy el asistente virtual y te ayudo a reservar.\n\n¿Para qué día querés la mesa?' },
  { de: 'cli', texto: 'Para hoy a la noche' },
  { de: 'bot', texto: 'Perfecto 🙌 ¿A qué hora y para cuántas personas?' },
  { de: 'cli', texto: 'A las 21:00, somos 4' },
  { de: 'bot', texto: 'Tengo lugar 😊 ¿Preferís *Salón* o *Terraza*?' },
  { de: 'cli', texto: 'Terraza' },
  { de: 'bot', texto: '¿A nombre de quién la dejo?' },
  { de: 'cli', texto: 'Carla' },
  { de: 'bot', texto: '✅ ¡Listo, {nombre}! Tu reserva quedó registrada:\n\n📅 {fecha}\n🕘 {hora} hs\n👥 {personas} personas\n📍 {ubicacion}\n🔖 Reserva #{numero}\n\nEl local te la confirma en breve. ¡Te esperamos!', efecto: 'reserva' },
]

const PEDIDO: Paso[] = [
  { de: 'cli', texto: 'Hola, quiero hacer un pedido' },
  { de: 'bot', texto: '¡Hola! 👋 Contame qué querés pedir. Si preferís, mirá la carta completa y armalo vos mismo 👉 crm.ristosuite.app/carta/demo' },
  { de: 'cli', texto: 'Quiero 2 milanesas napolitanas y 2 limonadas' },
  { de: 'bot', texto: '¡Excelente elección! 😋 ¿Lo retirás en el local o te lo enviamos?' },
  { de: 'cli', texto: 'Lo retiro' },
  { de: 'bot', texto: '¿Cómo pagás, efectivo o transferencia?' },
  { de: 'cli', texto: 'Efectivo' },
  { de: 'bot', texto: '✅ ¡Pedido #{numero} recibido!\n\n{detalle}\n\n💵 Total {total} · Retiro en el local · {medio}\n⏱️ Estará listo en 20-30 min.\n\n¡Gracias por elegirnos!', efecto: 'pedido' },
]

const ESCENARIOS = [
  { id: 'reserva', titulo: 'Reservar una mesa', texto: 'El cliente reserva por WhatsApp y la reserva aparece en el CRM.', pasos: RESERVA },
  { id: 'pedido', titulo: 'Hacer un pedido', texto: 'El cliente pide por WhatsApp y el pedido llega a la cocina.', pasos: PEDIDO },
] as const

interface Mensaje { de: 'cli' | 'bot' | 'aviso'; texto: string; hora: string }

const hora = () => new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
const rellenar = (t: string, d: Record<string, string>) => t.replace(/\{(\w+)\}/g, (_, k) => d[k] ?? '')
/** WhatsApp muestra *negrita* sin los asteriscos. */
function Texto({ t }: { t: string }) {
  return <>{t.split(/(\*[^*]+\*)/g).map((p, i) => (p.startsWith('*') && p.endsWith('*') && p.length > 2 ? <strong key={i}>{p.slice(1, -1)}</strong> : <span key={i}>{p}</span>))}</>
}

/**
 * Chat de WhatsApp guionado: quien presenta toca «enviar» por el cliente y el bot contesta solo. Al final del guion se crea de verdad
 * la reserva o el pedido en el negocio de demostración (para que se vea llegar en el CRM). No manda ningún WhatsApp real.
 */
export default function DemoWhatsapp({ alCrear }: { alCrear: () => void }) {
  const [escenario, setEscenario] = useState<(typeof ESCENARIOS)[number] | null>(null)
  const [mensajes, setMensajes] = useState<Mensaje[]>([])
  const [paso, setPaso] = useState(0)   // índice del próximo mensaje del guion
  const [escribiendo, setEscribiendo] = useState(false)
  const [datos, setDatos] = useState<Record<string, string>>({})
  const fin = useRef<HTMLDivElement>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const alCrearRef = useRef(alCrear)
  useEffect(() => { alCrearRef.current = alCrear }, [alCrear])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  useEffect(() => { fin.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [mensajes, escribiendo])

  const esperar = (ms: number) => new Promise<void>((r) => { timers.current.push(setTimeout(r, ms)) })
  const agregar = (m: Mensaje) => setMensajes((l) => [...l, m])

  /** Ejecuta el efecto del paso (crea la reserva o el pedido de verdad) y devuelve los datos para el texto. */
  async function ejecutar(efecto: 'reserva' | 'pedido'): Promise<ResultadoDemo> {
    if (efecto === 'reserva') return reservaDeChat({ nombre: 'Carla', personas: 4, hora: '21:00', ubicacion: 'Terraza' })
    return pedidoDeChat({ items: [{ nombre: 'Milanesa napolitana', cantidad: 2 }, { nombre: 'Limonada con menta', cantidad: 2 }], medio: 'efectivo' })
  }

  /** Responde el bot con todos los mensajes seguidos del guion hasta el próximo del cliente. */
  async function responder(pasos: readonly Paso[], desde: number) {
    let i = desde
    let d = datos
    while (i < pasos.length && pasos[i].de === 'bot') {
      setEscribiendo(true)
      await esperar(900 + Math.min(pasos[i].texto.length * 8, 1100))
      const p = pasos[i]
      if (p.efecto) {
        const r = await ejecutar(p.efecto)
        if (!r.ok) {
          setEscribiendo(false)
          agregar({ de: 'aviso', texto: r.error, hora: hora() })
          setPaso(pasos.length)
          return
        }
        d = { ...d, ...r.datos }
        setDatos(d)
        alCrearRef.current()
      }
      setEscribiendo(false)
      agregar({ de: 'bot', texto: rellenar(p.texto, d), hora: hora() })
      i += 1
      if (i < pasos.length && pasos[i].de === 'bot') await esperar(500)
    }
    setPaso(i)
    if (i >= pasos.length && pasos[pasos.length - 1].efecto) {
      await esperar(700)
      agregar({ de: 'aviso', texto: '👆 Mirá el CRM: ya aparece ahí.', hora: hora() })
    }
  }

  function empezar(e: (typeof ESCENARIOS)[number]) {
    timers.current.forEach(clearTimeout); timers.current = []
    setEscenario(e); setMensajes([]); setDatos({}); setPaso(0); setEscribiendo(false)
  }
  function reiniciar() {
    timers.current.forEach(clearTimeout); timers.current = []
    setEscenario(null); setMensajes([]); setDatos({}); setPaso(0); setEscribiendo(false)
  }

  function enviar() {
    if (!escenario || escribiendo || paso >= escenario.pasos.length || escenario.pasos[paso].de !== 'cli') return
    const p = escenario.pasos[paso]
    agregar({ de: 'cli', texto: p.texto, hora: hora() })
    setPaso(paso + 1)
    void responder(escenario.pasos, paso + 1)
  }

  const siguiente = escenario && paso < escenario.pasos.length && escenario.pasos[paso].de === 'cli' ? escenario.pasos[paso].texto : null
  const terminado = !!escenario && paso >= escenario.pasos.length && !escribiendo

  return (
    <div className="flex h-full flex-col bg-[#efeae2] text-[#111b21]">
      {/* encabezado */}
      <div className="flex shrink-0 items-center gap-2 bg-[#008069] px-2 py-2 pt-3 text-white">
        <ArrowLeft size={20} aria-hidden />
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/90 text-sm font-bold text-[#008069]">D</span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[15px] font-semibold">Demo Resto</p>
          <p className="text-[11px] text-white/80">{escribiendo ? 'escribiendo…' : 'en línea'}</p>
        </div>
        <Video size={20} aria-hidden /><Phone size={18} aria-hidden className="mx-1" />
      </div>

      {/* conversación */}
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-3" style={{ backgroundImage: 'radial-gradient(rgba(0,0,0,.04) 1px, transparent 1px)', backgroundSize: '14px 14px' }}>
        {!escenario ? (
          <div className="mx-auto mt-6 max-w-[17rem] space-y-2.5">
            <p className="rounded-lg bg-[#fff3c4] px-3 py-2 text-center text-[11px] leading-snug text-[#54450d]">Demostración: conversación de ejemplo. No se envía ningún WhatsApp real.</p>
            <p className="pt-1 text-center text-sm font-semibold">¿Qué querés mostrar?</p>
            {ESCENARIOS.map((e) => (
              <button key={e.id} onClick={() => empezar(e)} className="block w-full rounded-xl bg-white px-3.5 py-3 text-left shadow-sm transition hover:shadow active:scale-[.98]">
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
                  <p className="whitespace-pre-wrap break-words"><Texto t={m.texto} /></p>
                  <p className="mt-0.5 flex items-center justify-end gap-0.5 text-[10px] text-[#667781]">{m.hora}{m.de === 'cli' && <CheckCheck size={14} className="text-[#53bdeb]" aria-hidden />}</p>
                </div>
              </div>
            ))}
            {escribiendo && (
              <div className="flex justify-start"><div className="flex gap-1 rounded-lg rounded-tl-none bg-white px-3 py-2.5 shadow-sm" aria-label="escribiendo">
                {[0, 1, 2].map((n) => <span key={n} className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#8696a0]" style={{ animationDelay: `${n * 150}ms` }} />)}
              </div></div>
            )}
            <div ref={fin} />
          </>
        )}
      </div>

      {/* barra de escritura: muestra lo que "escribe" el cliente y se manda con un toque */}
      <div className="shrink-0 bg-[#f0f2f5] px-2 py-2">
        {terminado ? (
          <div className="flex gap-2">
            <button onClick={() => escenario && empezar(escenario)} className="flex-1 rounded-full bg-white px-3 py-2.5 text-sm font-medium text-[#008069] shadow-sm active:scale-[.98]">Repetir</button>
            <button onClick={reiniciar} className="flex-1 rounded-full bg-[#008069] px-3 py-2.5 text-sm font-medium text-white shadow-sm active:scale-[.98]">Otra conversación</button>
          </div>
        ) : (
          <div className="flex items-end gap-2">
            <div className="min-h-[2.5rem] flex-1 rounded-3xl bg-white px-3.5 py-2.5 text-[14px] leading-snug">
              {siguiente && !escribiendo ? siguiente : <span className="text-[#8696a0]">{escenario ? '' : 'Mensaje'}</span>}
            </div>
            <button onClick={enviar} disabled={!siguiente || escribiendo} aria-label="Enviar mensaje del cliente" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#00a884] text-white transition active:scale-95 disabled:opacity-50">
              {siguiente ? <Send size={18} aria-hidden /> : <Mic size={18} aria-hidden />}
            </button>
          </div>
        )}
        {siguiente && !escribiendo && <p className="mt-1 text-center text-[10px] text-[#667781]"><Check size={10} className="mr-0.5 inline" aria-hidden />Tocá enviar para mandar el mensaje del cliente</p>}
      </div>
    </div>
  )
}
