'use client'

import { useState } from 'react'
import { turnosDeFranja, type TurnoElegible } from '@/lib/turnos-web'

const masUnMinuto = (h: string) => {
  const t = Math.min(Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5)) + 1, 24 * 60 - 1)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

/**
 * La franja de una regla de aforo o de un bloqueo en un negocio sin horarios: se elige el turno y se guarda la franja que lo cubre
 * (campos ocultos hora_desde / hora_hasta / incluye_hasta). Una franja ya guardada se conserva tal cual si no se cambia.
 */
export default function SelectorFranja({ porTurno, desde, hasta, incluyeHasta = false, id }: { porTurno: TurnoElegible[]; desde?: string | null; hasta?: string | null; incluyeHasta?: boolean; id: string }) {
  const original = desde && hasta ? { desde: desde.slice(0, 5), hasta: hasta.slice(0, 5) } : null
  const nombre = original ? turnosDeFranja(porTurno, original.desde, original.hasta, incluyeHasta) : null
  const inicial = !original ? '' : porTurno.some((t) => t.nombre === nombre) ? nombre! : 'actual'
  const [valor, setValor] = useState(inicial)
  const turno = porTurno.find((t) => t.nombre === valor)
  const franja = !valor ? null : valor === inicial && original ? { ...original, incluye: incluyeHasta } : turno ? { desde: turno.hora, hasta: masUnMinuto(turno.hora), incluye: false } : null
  return (
    <div>
      <label className="label" htmlFor={id}>Turno</label>
      <input type="hidden" name="hora_desde" value={franja?.desde ?? ''} />
      <input type="hidden" name="hora_hasta" value={franja?.hasta ?? ''} />
      {franja?.incluye && <input type="hidden" name="incluye_hasta" value="on" />}
      <select id={id} value={valor} onChange={(e) => setValor(e.target.value)} className="input w-full">
        <option value="">Todo el día</option>
        {porTurno.map((t) => <option key={t.nombre} value={t.nombre}>{t.nombre}</option>)}
        {inicial === 'actual' && original && <option value="actual">{nombre ?? `${original.desde}–${original.hasta}`}</option>}
      </select>
    </div>
  )
}
