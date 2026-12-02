'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, QrCode, RefreshCw, ShieldAlert, Smartphone, WifiOff } from 'lucide-react'
import { consultarConexion, reiniciarConexion, type ResultadoAccionConexion } from '@/app/(panel)/conexion-actions'
import { useToast } from '@/components/feedback'
import { Spinner } from '@/components/ui'
import { coincideConNegocio, faseDe, formatearNumero, type RespuestaConexion, type SesionWaha } from '@/lib/conexion'

const CADA_RAPIDO_MS = 3000     // mientras se espera el QR o la conexión
const CADA_LENTO_MS = 30000     // conectada o caída: solo para mantener el estado al día
const ESPERA_MAX_MS = 150000    // si en 2 minutos y medio no apareció el QR, se corta la espera

interface Props { sesiones: SesionWaha[]; inicial: Record<string, ResultadoAccionConexion | null> }

export function ConexionLista({ sesiones, inicial }: Props) {
  return (
    <div className="space-y-4">
      {sesiones.map((s, i) => <div key={s.sesion} className="reveal" style={{ ['--i' as string]: i }}><TarjetaConexion sesion={s} inicial={inicial[s.sesion] ?? null} varias={sesiones.length > 1} /></div>)}
    </div>
  )
}

function TarjetaConexion({ sesion, inicial, varias }: { sesion: SesionWaha; inicial: ResultadoAccionConexion | null; varias: boolean }) {
  const toast = useToast()
  const [data, setData] = useState<RespuestaConexion | null>(inicial && inicial.ok ? inicial.data : null)
  const [error, setError] = useState<string | null>(inicial && !inicial.ok ? inicial.error : null)
  const [pidiendo, setPidiendo] = useState(false)          // se está pidiendo el reinicio
  const [esperandoDesde, setEsperandoDesde] = useState<number | null>(null)   // el usuario pidió reconectar: se espera el QR o la conexión
  const [cortada, setCortada] = useState(false)             // la espera se cortó por tiempo
  const [recienConectada, setRecienConectada] = useState(false)
  const fasePrevia = useRef<string | null>(data ? faseDe(data.estado) : null)

  const aplicar = useCallback((r: ResultadoAccionConexion) => {
    if (r.ok) {
      setError(null); setData(r.data)
      const f = faseDe(r.data.estado)
      if (f === 'conectado' && fasePrevia.current && fasePrevia.current !== 'conectado') { setRecienConectada(true); setEsperandoDesde(null); toast({ texto: 'WhatsApp conectado: el bot ya está funcionando' }) }
      if (f === 'qr' || f === 'conectado') setCortada(false)
      fasePrevia.current = f
    } else setError(r.error)
  }, [toast])

  const fase = data ? faseDe(data.estado) : 'error'
  const rapido = fase === 'qr' || fase === 'conectando' || esperandoDesde !== null

  // Actualización automática: rápida mientras se espera el QR / la conexión, lenta el resto del tiempo. Se pausa si la pestaña no está a la vista.
  useEffect(() => {
    let vivo = true
    let t: ReturnType<typeof setTimeout>
    const ciclo = async () => {
      if (!vivo) return
      if (!document.hidden) {
        if (esperandoDesde !== null && Date.now() - esperandoDesde > ESPERA_MAX_MS) { setEsperandoDesde(null); setCortada(true) }
        else { try { const r = await consultarConexion(sesion.sesion); if (vivo) aplicar(r) } catch { /* se reintenta en el próximo ciclo */ } }
      }
      if (vivo) t = setTimeout(ciclo, rapido ? CADA_RAPIDO_MS : CADA_LENTO_MS)
    }
    t = setTimeout(ciclo, rapido ? CADA_RAPIDO_MS : CADA_LENTO_MS)
    return () => { vivo = false; clearTimeout(t) }
  }, [sesion.sesion, rapido, esperandoDesde, aplicar])

  const reconectar = async () => {
    setPidiendo(true); setCortada(false); setRecienConectada(false); setError(null)
    try {
      const r = await reiniciarConexion(sesion.sesion)
      if (r.ok) { aplicar(r); setEsperandoDesde(Date.now()) }
      else if (r.codigo === 'no_se_puede_reiniciar') {
        // alguien más ya la estaba reconectando (o se conectó sola): se muestra cómo está ahora
        const c = await consultarConexion(sesion.sesion); aplicar(c); setEsperandoDesde(Date.now())
      } else setError(r.error)
    } catch { setError('No se pudo completar la operación. Probá de nuevo.') }
    setPidiendo(false)
  }

  const coincide = fase === 'conectado' ? coincideConNegocio(data?.numero ?? null, [sesion.numero]) : null
  const titulo = sesion.etiqueta ?? (varias ? sesion.sesion : 'WhatsApp del bot')

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rs-border px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className={'grid h-10 w-10 shrink-0 place-items-center rounded-full ' + (fase === 'conectado' ? 'bg-rs-ok/15 text-rs-ok' : fase === 'caida' ? 'bg-rs-danger/15 text-rs-danger' : fase === 'error' ? 'bg-rs-muted/20 text-rs-muted' : 'bg-rs-warn/15 text-rs-warn')}>
            {fase === 'conectado' ? <Smartphone size={18} /> : fase === 'caida' ? <WifiOff size={18} /> : fase === 'error' ? <AlertTriangle size={18} /> : <QrCode size={18} />}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold">{titulo}</h2>
            <p className="truncate text-sm text-rs-muted">{data?.numero ? <>Número: <span className="font-medium text-rs-text">{formatearNumero(data.numero)}</span>{data.nombre ? ` · ${data.nombre}` : ''}</> : 'Sin número vinculado'}</p>
          </div>
        </div>
        <EstadoBadge fase={fase} />
      </div>

      <div className="space-y-4 px-5 py-5">
        {error && <p role="alert" className="flex items-start gap-2 rounded-rs border border-rs-danger/30 bg-rs-danger/10 px-3 py-2 text-sm text-rs-danger"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{error}</p>}

        {recienConectada && fase === 'conectado' && <p role="status" className="flex items-start gap-2 rounded-rs border border-rs-ok/30 bg-rs-ok/10 px-3 py-2 text-sm text-rs-ok"><CheckCircle2 size={16} className="mt-0.5 shrink-0" />¡Listo! El WhatsApp quedó vinculado y el bot vuelve a recibir y responder mensajes.</p>}

        {coincide === false && (
          <p role="alert" className="flex items-start gap-2 rounded-rs border border-rs-warn/40 bg-rs-warn/10 px-3 py-2 text-sm text-rs-warn">
            <ShieldAlert size={16} className="mt-0.5 shrink-0" />
            <span>El número conectado (<b>{formatearNumero(data?.numero ?? null)}</b>) no es el número que se espera para esta conexión{sesion.numero ? <> (<b>{formatearNumero(sesion.numero)}</b>)</> : null}. Si escaneaste el código con otro teléfono, el bot va a responder desde ese número. Si no es lo que querías, avisá a soporte.</span>
          </p>
        )}

        {fase === 'conectado' && <p className="text-sm text-rs-muted">Todo en orden: el bot está recibiendo y respondiendo mensajes. Esta pantalla se actualiza sola; si el WhatsApp se desconecta, vas a ver acá el botón para reconectarlo.</p>}

        {fase === 'caida' && esperandoDesde === null && (
          <div className="space-y-3">
            <p className="text-sm">{cortada ? 'No apareció el código a tiempo.' : 'El WhatsApp del bot está desconectado.'} <span className="text-rs-muted">Mientras tanto el bot no recibe ni responde mensajes. Tené a mano el celular con el WhatsApp del negocio para vincularlo de nuevo.</span></p>
            <button onClick={reconectar} disabled={pidiendo} className="btn btn-primary">{pidiendo ? <Spinner size={14} /> : <RefreshCw size={15} />}Reconectar con código QR</button>
            <Precauciones />
          </div>
        )}

        {(fase === 'conectando' || (fase === 'caida' && esperandoDesde !== null)) && (
          <p className="flex items-center gap-2 text-sm text-rs-muted"><Spinner size={14} />Preparando el código QR… puede tardar unos segundos.</p>
        )}

        {fase === 'qr' && data?.qr && (
          <div className="grid items-center gap-6 sm:grid-cols-[auto_1fr]">
            <div className="mx-auto w-fit rounded-rs-lg bg-white p-3 shadow-lg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={data.qr} alt="Código QR para vincular el WhatsApp del bot" width={264} height={264} className="h-[220px] w-[220px] sm:h-[264px] sm:w-[264px]" />
            </div>
            <div className="space-y-3 text-sm">
              <p className="font-semibold">Escaneá este código con el celular del negocio</p>
              <ol className="list-decimal space-y-1.5 pl-5 text-rs-muted">
                <li>Abrí WhatsApp (o WhatsApp Business) en ese celular.</li>
                <li>Entrá a <b className="text-rs-text">Ajustes</b> (en Android, los tres puntos) → <b className="text-rs-text">Dispositivos vinculados</b>.</li>
                <li>Tocá <b className="text-rs-text">Vincular un dispositivo</b> y apuntá la cámara a este código.</li>
              </ol>
              <p className="text-xs text-rs-muted">El código se renueva solo cada pocos segundos. Si abriste esta pantalla desde el mismo celular, no vas a poder escanearlo: abrila desde una computadora u otro teléfono.</p>
            </div>
          </div>
        )}
        {fase === 'qr' && !data?.qr && <p className="flex items-center gap-2 text-sm text-rs-muted"><Spinner size={14} />Esperando el código QR…</p>}

        {fase === 'error' && (
          <div className="space-y-3">
            <p className="text-sm text-rs-muted">{data?.estado === 'NO_EXISTE' ? 'Esta conexión no figura en el servidor de WhatsApp. Avisá a soporte.' : 'No pudimos saber cómo está esta conexión en este momento.'}</p>
            <button onClick={async () => { setError(null); try { aplicar(await consultarConexion(sesion.sesion)) } catch { setError('No se pudo completar la operación. Probá de nuevo.') } }} className="btn btn-sm"><RefreshCw size={13} />Volver a consultar</button>
          </div>
        )}
      </div>
    </section>
  )
}

function EstadoBadge({ fase }: { fase: string }) {
  const [texto, cls] = fase === 'conectado' ? ['Conectado', 'bg-rs-ok/15 text-rs-ok'] : fase === 'caida' ? ['Desconectado', 'bg-rs-danger/15 text-rs-danger'] : fase === 'qr' ? ['Esperando el escaneo', 'bg-rs-warn/15 text-rs-warn'] : fase === 'conectando' ? ['Conectando…', 'bg-rs-warn/15 text-rs-warn'] : ['Sin datos', 'bg-rs-muted/20 text-rs-muted']
  return <span className={'badge ' + cls}><span className="h-1.5 w-1.5 rounded-full bg-current" />{texto}</span>
}

function Precauciones() {
  return (
    <details className="group rounded-rs border border-rs-border px-3 py-2 text-sm">
      <summary className="cursor-pointer select-none font-medium text-rs-muted hover:text-rs-text">Antes de reconectar</summary>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-rs-muted">
        <li>Si en el celular WhatsApp te muestra <b className="text-rs-text">«Este número de teléfono no puede usar WhatsApp»</b>, <b className="text-rs-text">no reconectes desde acá</b>: pedí la revisión desde la propia app (una sola vez) y avisá a soporte.</li>
        <li>Vinculá siempre el celular con el <b className="text-rs-text">mismo número</b> que ya usaba el bot.</li>
        <li>Si la conexión se cae seguido, no insistas con reconectar una y otra vez: avisá a soporte para revisar el teléfono.</li>
      </ul>
    </details>
  )
}
