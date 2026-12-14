'use client'

import { useState } from 'react'
import Modal from '@/components/modal'
import { numeroVisible, type Reserva } from '@/lib/reservas'

/** Cuántos vinieron y en qué mesa. Con la fecha de hoy o pasada propone la cantidad reservada; antes, queda vacía (para anotar solo la mesa). */
export default function DialogoAsistencia({ r, conMesa, hoy, ocupado, onClose, onGuardar }: {
  r: Reserva; conMesa: boolean; hoy: string; ocupado: boolean; onClose: () => void; onGuardar: (personas: number | null, mesa?: string) => void
}) {
  const llegada = !r.fecha || r.fecha <= hoy
  const [personas, setPersonas] = useState(String(r.asistencia_personas ?? (llegada ? r.cantidad_personas ?? '' : '')))
  const [mesa, setMesa] = useState(r.mesa_anotada ?? '')
  const n = personas.trim() === '' ? null : Number(personas)
  const valido = n === null || (Number.isInteger(n) && n >= 1 && n <= 10000)
  const marcada = r.asistencia_personas !== null
  return (
    <Modal titulo={`Asistencia · reserva #${numeroVisible(r)}`} onClose={onClose} ancho="max-w-sm">
      <form onSubmit={(e) => { e.preventDefault(); if (valido) onGuardar(n, conMesa ? mesa : undefined) }} className="space-y-4">
        <p className="text-sm text-rs-muted">{r.cliente_nombre ?? 'Sin nombre'} · reservó {r.cantidad_personas ?? '—'} personas</p>
        <label className="block text-sm font-semibold">¿Cuántas personas vinieron?
          <input type="number" inputMode="numeric" min={1} max={10000} autoFocus value={personas} onChange={(e) => setPersonas(e.target.value)} onFocus={(e) => e.target.select()} placeholder="Todavía no llegaron" className="input mt-1 w-full" />
        </label>
        {conMesa && (
          <label className="block text-sm font-semibold">Mesa
            <input value={mesa} onChange={(e) => setMesa(e.target.value)} maxLength={30} placeholder="Ej.: 12 o 12 + 13" className="input mt-1 w-full" />
          </label>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {marcada && <button type="button" disabled={ocupado} onClick={() => onGuardar(null, conMesa ? mesa : undefined)} className="btn btn-sm btn-danger mr-auto">Quitar asistencia</button>}
          <button type="button" onClick={onClose} className="btn btn-sm">Cancelar</button>
          <button type="submit" disabled={ocupado || !valido} className="btn btn-sm btn-primary">Guardar</button>
        </div>
      </form>
    </Modal>
  )
}
