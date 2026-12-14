'use client'

import { useActionState, useTransition } from 'react'
import { X } from 'lucide-react'
import { agregarRrpp, quitarRrpp } from '@/app/(panel)/rrpp-actions'
import { useResultado, useToast } from '@/components/feedback'

/** La lista de RRPP que se ofrece al cargar o editar una reserva. */
export default function ConfigRrpp({ lista, puedeEditar }: { lista: { id: string; nombre: string }[]; puedeEditar: boolean }) {
  const [state, accion, guardando] = useActionState(agregarRrpp, null)
  const [quitando, start] = useTransition()
  const toast = useToast()
  useResultado(state, 'RRPP agregado')
  const quitar = (id: string) => start(async () => { const r = await quitarRrpp(id); if (!r.ok) toast({ tipo: 'error', texto: r.error ?? 'No se pudo quitar' }) })
  return (
    <div className="mt-3 space-y-3">
      {lista.length === 0
        ? <p className="text-sm text-rs-muted">Todavía no hay ninguno cargado.</p>
        : (
          <ul className="flex flex-wrap gap-2">
            {lista.map((x) => (
              <li key={x.id} className="inline-flex items-center gap-1.5 rounded-full border border-rs-control py-1 pl-3 pr-1.5 text-sm">
                {x.nombre}
                {puedeEditar && <button type="button" disabled={quitando} onClick={() => quitar(x.id)} aria-label={`Quitar ${x.nombre} de la lista`} title="Quitar de la lista" className="rounded-full p-1 text-rs-muted hover:bg-rs-danger/15 hover:text-rs-danger"><X size={13} /></button>}
              </li>
            ))}
          </ul>
        )}
      {puedeEditar && (
        <form action={accion} className="flex max-w-sm gap-2">
          <input name="nombre" maxLength={40} required placeholder="Nombre del RRPP" aria-label="Nombre del RRPP" className="input w-full" />
          <button type="submit" disabled={guardando} className="btn btn-primary shrink-0">Agregar</button>
        </form>
      )}
    </div>
  )
}
