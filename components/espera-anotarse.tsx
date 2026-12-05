'use client'

// Sitio de reservas (módulo "Lista de espera"): si hay horarios completos, ofrece anotarse.
import { useEffect, useState } from 'react'
import { BellRing, MessageCircle } from 'lucide-react'
import { anotarListaEspera } from '@/app/reservar/[slug]/espera-actions'
import type { SlotWeb } from '@/app/reservar/[slug]/actions'
import { traducir, type Variante } from '@/lib/idioma'
import { mensajeInscripcion } from '@/lib/lista-espera'
import { unirNombre } from '@/lib/nombres'

export default function AnotarseEspera({ slug, local, campana, sede, tipo, fecha, personas, ubicacion, ubicaciones, slots, variante = 'voseo' }: { slug: string; local: string; campana: string; sede: string; tipo: string; fecha: string; personas: number; ubicacion: string; ubicaciones: string[]; slots: SlotWeb[]; variante?: Variante }) {
  const tr = (t: string) => traducir(variante, t)
  const completos = slots.filter((s) => s.motivo === 'completo').map((s) => s.hora)
  const [abierto, setAbierto] = useState(false)
  const [hora, setHora] = useState('')
  const [cualquiera, setCualquiera] = useState(false)
  const [nombre, setNombre] = useState('')
  const [apellido, setApellido] = useState('')
  const [observaciones, setObservaciones] = useState('')
  const [error, setError] = useState('')
  const [envio, setEnvio] = useState<{ url: string; codigo: string } | null>(null)
  const [enviando, setEnviando] = useState(false)
  useEffect(() => { setEnvio(null); setError(''); setHora('') }, [fecha, personas, ubicacion, sede])
  if (completos.length === 0) return null
  const horaElegida = completos.includes(hora) ? hora : completos[0]
  const lugar = ubicacion === '*' || cualquiera ? '*' : ubicacion

  if (envio) {
    return (
      <div role="status" className="space-y-2 rounded-rs-lg border border-rs-warn/40 bg-rs-warn/10 p-3 text-sm" data-espera-envio>
        <p className="font-semibold">{tr('¡Último paso: mandá el mensaje por WhatsApp!')}</p>
        <p className="text-rs-muted">{tr('Todavía no estás en la lista: entrás cuando nos llegue el mensaje desde tu número. Mandalo sin cambiarlo (lleva tu código).')}</p>
        <p className="text-center text-2xl font-bold tracking-widest text-rs-lime" aria-label="Tu código">{envio.codigo}</p>
        <a href={envio.url} className="btn btn-primary h-12 w-full text-base"><MessageCircle size={18} />Enviar por WhatsApp</a>
        <p className="text-xs text-rs-muted">{tr('Si se libera un lugar te escribimos con un link para reservarlo. Anotarte no asegura el lugar.')}</p>
      </div>
    )
  }
  return (
    <div className="rounded-rs-lg border border-rs-warn/40 bg-rs-warn/10 p-3 text-sm" data-lista-espera>
      <p className="font-semibold">{tr('¿El horario que querés está completo?')}</p>
      {!abierto ? (
        <button type="button" onClick={() => setAbierto(true)} className="btn mt-2"><BellRing size={15} />Avisarme si se libera</button>
      ) : (
        <form className="mt-2 space-y-2" onSubmit={async (ev) => {
          ev.preventDefault(); if (enviando) return; setEnviando(true); setError('')
          const completo = unirNombre(nombre, apellido)
          const r = await anotarListaEspera(slug, { sede, tipo, fecha, hora: horaElegida, ubicacion: lugar, personas, nombre: completo, observaciones, campana }).catch(() => ({ ok: false as const, error: 'No pudimos anotarte. Revisá tu conexión y probá de nuevo.' }))
          setEnviando(false)
          if (r.ok) setEnvio({ codigo: r.codigo, url: `https://wa.me/${r.whatsapp}?text=${encodeURIComponent(mensajeInscripcion({ local, codigo: r.codigo, nombre: completo, fecha, hora: horaElegida, personas }))}` })
          else setError(tr(r.error))
        }}>
          <div><label className="label" htmlFor="le_hora">Horario</label><select id="le_hora" className="input w-full" value={horaElegida} onChange={(e) => setHora(e.target.value)}>{completos.map((h) => <option key={h} value={h}>{h}</option>)}</select></div>
          {ubicacion && ubicacion !== '*' && ubicaciones.length > 1 && (
            <label className="flex items-center gap-2"><input type="checkbox" checked={cualquiera} onChange={(e) => setCualquiera(e.target.checked)} className="h-4 w-4" />Me sirve cualquier ubicación (no solo {ubicacion})</label>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <div><label className="label" htmlFor="le_nombre">Nombre *</label><input id="le_nombre" className="input w-full" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} autoComplete="given-name" required /></div>
            <div><label className="label" htmlFor="le_apellido">Apellido *</label><input id="le_apellido" className="input w-full" value={apellido} onChange={(e) => setApellido(e.target.value)} maxLength={60} autoComplete="family-name" required /></div>
          </div>
          <div><label className="label" htmlFor="le_obs">Observaciones (opcional)</label><textarea id="le_obs" className="input w-full" rows={2} maxLength={400} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} /></div>
          {error && <p role="alert" className="text-rs-danger">{error}</p>}
          <button disabled={enviando} className="btn btn-primary w-full">{enviando ? 'Guardando…' : `Anotarme (${personas} ${personas === 1 ? 'persona' : 'personas'})`}</button>
          <p className="text-xs text-rs-muted">{tr('No te pedimos el teléfono: usamos el de tu WhatsApp. Anotarte no asegura la reserva.')}</p>
        </form>
      )}
    </div>
  )
}
