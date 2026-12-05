'use client'

// Sitio de reservas (módulo "Lista de espera"): si hay horarios completos, ofrece anotarse.
import { useEffect, useState } from 'react'
import { BellRing, Check } from 'lucide-react'
import { anotarListaEspera } from '@/app/reservar/[slug]/espera-actions'
import type { SlotWeb } from '@/app/reservar/[slug]/actions'
import { traducir, type Variante } from '@/lib/idioma'

export default function AnotarseEspera({ slug, sede, tipo, fecha, personas, ubicacion, ubicaciones, slots, variante = 'voseo' }: { slug: string; sede: string; tipo: string; fecha: string; personas: number; ubicacion: string; ubicaciones: string[]; slots: SlotWeb[]; variante?: Variante }) {
  const tr = (t: string) => traducir(variante, t)
  const completos = slots.filter((s) => s.motivo === 'completo').map((s) => s.hora)
  const [abierto, setAbierto] = useState(false)
  const [hora, setHora] = useState('')
  const [cualquiera, setCualquiera] = useState(false)
  const [nombre, setNombre] = useState('')
  const [telefono, setTelefono] = useState('')
  const [error, setError] = useState('')
  const [listo, setListo] = useState(false)
  const [enviando, setEnviando] = useState(false)
  useEffect(() => { setListo(false); setError(''); setHora('') }, [fecha, personas, ubicacion, sede])
  if (completos.length === 0) return null
  const horaElegida = completos.includes(hora) ? hora : completos[0]
  const lugar = ubicacion === '*' || cualquiera ? '*' : ubicacion

  if (listo) {
    return (
      <div role="status" className="rounded-rs-lg border border-rs-ok/40 bg-rs-ok/10 p-3 text-sm">
        <p className="flex items-center gap-2 font-semibold text-rs-ok"><Check size={16} />Quedaste en la lista de espera</p>
        <p className="mt-1 text-rs-muted">{tr('Si se libera un lugar te escribimos por WhatsApp con un link para reservarlo. Anotarte no asegura el lugar.')}</p>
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
          const r = await anotarListaEspera(slug, { sede, tipo, fecha, hora: horaElegida, ubicacion: lugar, personas, nombre, telefono }).catch(() => ({ ok: false as const, error: 'No pudimos anotarte. Revisá tu conexión y probá de nuevo.' }))
          setEnviando(false)
          if (r.ok) setListo(true); else setError(tr(r.error))
        }}>
          <div><label className="label" htmlFor="le_hora">Horario</label><select id="le_hora" className="input w-full" value={horaElegida} onChange={(e) => setHora(e.target.value)}>{completos.map((h) => <option key={h} value={h}>{h}</option>)}</select></div>
          {ubicacion && ubicacion !== '*' && ubicaciones.length > 1 && (
            <label className="flex items-center gap-2"><input type="checkbox" checked={cualquiera} onChange={(e) => setCualquiera(e.target.checked)} className="h-4 w-4" />Me sirve cualquier ubicación (no solo {ubicacion})</label>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <div><label className="label" htmlFor="le_nombre">Nombre y apellido</label><input id="le_nombre" className="input w-full" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} autoComplete="name" required /></div>
            <div><label className="label" htmlFor="le_tel">WhatsApp</label><input id="le_tel" className="input w-full" type="tel" inputMode="tel" autoComplete="tel" placeholder="341 5551234" value={telefono} onChange={(e) => setTelefono(e.target.value)} maxLength={30} required /></div>
          </div>
          {error && <p role="alert" className="text-rs-danger">{error}</p>}
          <button disabled={enviando} className="btn btn-primary w-full">{enviando ? 'Guardando…' : `Anotarme (${personas} ${personas === 1 ? 'persona' : 'personas'})`}</button>
          <p className="text-xs text-rs-muted">{tr('Te mandamos un solo mensaje, y solo si se libera lugar. Anotarte no asegura la reserva.')}</p>
        </form>
      )}
    </div>
  )
}
