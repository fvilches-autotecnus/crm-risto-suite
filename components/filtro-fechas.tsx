'use client'

import { useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { FechaInput } from '@/components/inputs'
import { iniciarCarga } from '@/lib/carga'

const OPCIONES = [7, 14, 30, 90]
const sumarDias = (iso: string, d: number) => new Date(new Date(iso + 'T12:00:00Z').getTime() + d * 86400000).toISOString().slice(0, 10)

/**
 * Período de un listado: últimos N días, todo el historial o un rango de fechas. Guarda la elección en ?dias= o ?desde=&hasta= y conserva el resto de los filtros.
 * `porDefecto` son los días que se muestran cuando la dirección no trae nada (esa opción no ensucia la dirección).
 */
export default function FiltroFechas({ dias, todo, desde, hasta, hoy, porDefecto = 7 }: { dias: number; todo: boolean; desde?: string; hasta?: string; hoy: string; porDefecto?: number }) {
  const router = useRouter()
  const pathname = usePathname()
  const [rango, setRango] = useState(!!desde)   // ¿está elegido "Rango de fechas"? (aunque todavía no se haya aplicado)
  const [d1, setD1] = useState(desde ?? sumarDias(hoy, -(porDefecto - 1)))
  const [d2, setD2] = useState(hasta ?? hoy)
  const [error, setError] = useState<string | null>(null)

  const ir = (c: Record<string, string>) => {
    const p = new URLSearchParams(window.location.search)
    for (const k of ['dias', 'desde', 'hasta', 'pagina']) p.delete(k)
    for (const [k, v] of Object.entries(c)) if (v) p.set(k, v)
    iniciarCarga()
    router.push(`${pathname}?${p.toString()}`)
  }
  const aplicarRango = () => {
    if (!d1 || !d2) { setError('Elegí las dos fechas.'); return }
    if (d1 > d2) { setError('La fecha de inicio no puede ser posterior a la final.'); return }
    if (d2 > hoy) { setError('La fecha final no puede ser futura.'); return }
    if ((Date.parse(d2) - Date.parse(d1)) / 86400000 > 365) { setError('El rango puede ser de hasta un año.'); return }
    setError(null); ir({ desde: d1, hasta: d2 })
  }
  const valor = rango ? 'rango' : todo ? 'todo' : String(dias)
  const opciones = OPCIONES.includes(porDefecto) ? OPCIONES : [...OPCIONES, porDefecto].sort((a, b) => a - b)
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
      <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.05em] text-rs-muted">
        Período:
        <select
          value={valor}
          onChange={(e) => {
            const v = e.target.value
            if (v === 'rango') { setRango(true); return }
            setRango(false); setError(null)
            ir(v === 'todo' ? { dias: 'todo' } : Number(v) === porDefecto ? {} : { dias: v })
          }}
          className="input normal-case tracking-normal"
        >
          {opciones.map((d) => <option key={d} value={d}>Últimos {d} días</option>)}
          <option value="todo">Todo el historial</option>
          <option value="rango">Rango de fechas…</option>
        </select>
      </label>
      {rango && (
        <div className="flex flex-wrap items-end gap-2" role="group" aria-label="Rango de fechas">
          <div><label className="label" htmlFor="ff_desde">Desde</label><FechaInput id="ff_desde" value={d1} max={hoy} onChange={(v) => { if (v) setD1(v) }} className="w-36" /></div>
          <div><label className="label" htmlFor="ff_hasta">Hasta</label><FechaInput id="ff_hasta" value={d2} max={hoy} onChange={(v) => { if (v) setD2(v) }} className="w-36" /></div>
          <button type="button" onClick={aplicarRango} className="btn btn-primary">Aplicar</button>
          {error && <p role="alert" className="basis-full text-xs text-rs-danger">{error}</p>}
        </div>
      )}
    </div>
  )
}
