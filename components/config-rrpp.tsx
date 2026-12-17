'use client'

import { useActionState, useTransition } from 'react'
import { X } from 'lucide-react'
import { agregarRrpp, quitarRrpp, rrppPorDefecto, vincularRrpp } from '@/app/(panel)/rrpp-actions'
import type { ActionResult } from '@/app/(panel)/actions'
import { useResultado, useToast } from '@/components/feedback'

/** La lista de RRPP que se ofrece al cargar o editar una reserva, cuál aparece puesto y qué usuario es cada uno. */
export default function ConfigRrpp({ lista, usuarios = [], puedeEditar }: { lista: { id: string; nombre: string; por_defecto: boolean }[]; usuarios?: { id: string; nombre: string; rrppId: string }[]; puedeEditar: boolean }) {
  const [state, accion, guardando] = useActionState(agregarRrpp, null)
  const [quitando, start] = useTransition()
  const toast = useToast()
  useResultado(state, 'RRPP agregado')
  const guardar = (fn: () => Promise<ActionResult>) => start(async () => { const r = await fn(); toast(r.ok ? { texto: 'Guardado' } : { tipo: 'error', texto: r.error ?? 'No se pudo guardar' }) })
  const porDefecto = lista.find((x) => x.por_defecto)?.id ?? ''
  const hayOficial = lista.some((x) => x.nombre === 'OFICIAL')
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
      {puedeEditar && lista.length > 0 && (
        <div className="space-y-3 border-t border-rs-border/60 pt-3">
          <div className="max-w-sm">
            <label className="label" htmlFor="rrpp_defecto">RRPP por defecto</label>
            <select key={porDefecto} id="rrpp_defecto" defaultValue={porDefecto} disabled={quitando} onChange={(e) => { const v = e.target.value; guardar(() => rrppPorDefecto(v)) }} className="input w-full">
              <option value="">{hayOficial ? 'OFICIAL' : 'Ninguno'}</option>
              {lista.filter((x) => x.nombre !== 'OFICIAL' || x.por_defecto).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>
            <p className="mt-1 text-xs text-rs-muted">Es el que aparece puesto en una reserva nueva si el usuario no tiene uno propio.</p>
          </div>
          {usuarios.length > 0 && (
            <div>
              <span className="label">RRPP de cada usuario</span>
              <ul className="max-w-lg divide-y divide-rs-border/60">
                {usuarios.map((u) => (
                  <li key={u.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 truncate">{u.nombre}</span>
                    <select key={u.rrppId} aria-label={`RRPP de ${u.nombre}`} defaultValue={u.rrppId} disabled={quitando} onChange={(e) => { const v = e.target.value; guardar(() => vincularRrpp(u.id, v)) }} className="input w-44 shrink-0">
                      <option value="">El de por defecto</option>
                      {lista.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
                    </select>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
