'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { PUNTO_ESTADO } from '@/components/menu-estado'
import { iniciarCarga } from '@/lib/carga'
import { SIN_RRPP } from '@/lib/columnas-reservas'
import { ESTADOS, labelTipo } from '@/lib/reservas'

/**
 * Búsqueda y filtros de las reservas del día en el inicio. El buscador (nombre del cliente, teléfono o número) está siempre a la vista;
 * el resto de los filtros van plegados detrás del botón «Filtros» (y se abren solos si ya hay alguno aplicado).
 * Todo vive en la URL junto con ?fecha=, y solo recorta la lista de reservas: el aforo y los totales muestran el día completo.
 */
export default function FiltrosInicio({ conteos, tipos, etiquetasTipo = {}, ubicaciones, turnos, rrpps, total, visibles }: {
  conteos: Record<string, number>; tipos: string[]; etiquetasTipo?: Record<string, string>; ubicaciones: string[]; turnos: string[]
  rrpps: { lista: string[]; anteriores: string[] } | null; total: number; visibles: number
}) {
  const router = useRouter()
  const sp = useSearchParams()
  const [q, setQ] = useState(sp.get('q') ?? '')
  const estado = sp.get('estado') ?? '', tipo = sp.get('tipo') ?? '', turno = sp.get('turno') ?? '', ubic = sp.get('ubic') ?? '', rrpp = sp.get('rrpp') ?? ''
  const detalle = [estado, tipo, turno, ubic, rrpp].filter(Boolean).length   // los que están dentro del panel plegado
  const [abierto, setAbierto] = useState(detalle > 0)
  const buscador = useRef<HTMLInputElement>(null)
  const hayFiltros = detalle > 0 || !!q.trim()

  const set = (cambios: Record<string, string>) => {
    const p = new URLSearchParams(window.location.search)   // no `sp`: puede estar atrasado si hay una navegación en curso
    for (const [k, v] of Object.entries(cambios)) v ? p.set(k, v) : p.delete(k)
    iniciarCarga()
    router.push('/?' + p.toString())
  }

  // si la dirección cambia desde afuera (por ejemplo «Restablecer» o el botón atrás), el cuadro de búsqueda la sigue
  useEffect(() => { setQ(sp.get('q') ?? '') }, [sp])
  useEffect(() => {
    const t = setTimeout(() => (sp.get('q') ?? '') !== q.trim() && set({ q: q.trim() }), 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  const activos: { clave: string; texto: string }[] = [
    ...(estado ? [{ clave: 'estado', texto: `Estado: ${ESTADOS.find((e) => e.value === estado)?.label ?? estado}` }] : []),
    ...(turno ? [{ clave: 'turno', texto: `Turno: ${turno}` }] : []),
    ...(tipo ? [{ clave: 'tipo', texto: `Tipo: ${labelTipo(tipo, etiquetasTipo)}` }] : []),
    ...(ubic ? [{ clave: 'ubic', texto: `Ubicación: ${ubic}` }] : []),
    ...(rrpps && rrpp ? [{ clave: 'rrpp', texto: rrpp === SIN_RRPP ? 'Sin RRPP' : `RRPP: ${rrpp}` }] : []),
  ]
  const chip = (activo: boolean) => 'btn btn-sm ' + (activo ? 'btn-primary' : '')

  return (
    <div className="card space-y-3 p-3 sm:p-4" data-filtros-inicio>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-rs-muted" />
          <input ref={buscador} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cliente, teléfono o número" aria-label="Buscar reserva" className="input w-full pl-9" />
          {q && <button type="button" onClick={() => setQ('')} aria-label="Borrar búsqueda" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-rs-muted transition hover:text-rs-text"><X size={14} /></button>}
        </div>
        <button type="button" onClick={() => setAbierto((a) => !a)} aria-expanded={abierto} aria-controls="filtros-inicio-detalle" className={'btn ' + (detalle > 0 ? 'border-rs-lime/60 text-rs-lime' : '')}>
          <SlidersHorizontal size={14} aria-hidden />Filtros{detalle > 0 && <span className="ml-0.5 rounded-full bg-rs-lime px-1.5 text-[11px] font-bold text-rs-on-lime">{detalle}</span>}
        </button>
      </div>

      <div id="filtros-inicio-detalle" hidden={!abierto} className="space-y-3 border-t border-rs-border/60 pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="label mb-0 mr-1 w-14 shrink-0">Estado</span>
          <button onClick={() => set({ estado: '' })} className={chip(!estado)}>Todos <span className="opacity-70">{total}</span></button>
          {ESTADOS.filter((e) => (conteos[e.value] ?? 0) > 0 || estado === e.value).map((e) => (
            <button key={e.value} onClick={() => set({ estado: estado === e.value ? '' : e.value })} className={chip(estado === e.value)}>
              <span className={'h-1.5 w-1.5 rounded-full ' + PUNTO_ESTADO[e.value]} />{e.label} <span className="opacity-70">{conteos[e.value] ?? 0}</span>
            </button>
          ))}
        </div>
        {(turnos.length > 0 || tipos.length > 0 || ubicaciones.length > 0 || rrpps) && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="label mb-0 mr-1 w-14 shrink-0">Detalle</span>
            {turnos.length > 0 && (
              <select aria-label="Turno" value={turno} onChange={(e) => set({ turno: e.target.value })} className="input">
                <option value="">Todos los turnos</option>
                {turnos.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            )}
            {tipos.length > 0 && (
              <select aria-label="Tipo de reserva" value={tipo} onChange={(e) => set({ tipo: e.target.value })} className="input">
                <option value="">Todos los tipos</option>
                {tipos.map((t) => <option key={t} value={t}>{labelTipo(t, etiquetasTipo)}</option>)}
              </select>
            )}
            {ubicaciones.length > 0 && (
              <select aria-label="Ubicación" value={ubic} onChange={(e) => set({ ubic: e.target.value })} className="input">
                <option value="">Todas las ubicaciones</option>
                {ubicaciones.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            )}
            {rrpps && (
              <select aria-label="RRPP" value={rrpp} onChange={(e) => set({ rrpp: e.target.value })} className="input">
                <option value="">Todos los RRPP</option>
                <option value={SIN_RRPP}>Sin RRPP</option>
                {rrpps.lista.map((x) => <option key={x} value={x}>{x}</option>)}
                {rrpps.anteriores.length > 0 && <optgroup label="Ya no están en la lista">{rrpps.anteriores.map((x) => <option key={x} value={x}>{x}</option>)}</optgroup>}
              </select>
            )}
          </div>
        )}
      </div>

      {hayFiltros && (
        <div className="flex flex-wrap items-center gap-2 border-t border-rs-border/60 pt-3 text-xs text-rs-muted">
          <span>Mostrando <span className="font-semibold text-rs-text">{visibles}</span> de <span className="font-semibold text-rs-text">{total}</span> reserva{total === 1 ? '' : 's'} del día</span>
          {activos.map((a) => (
            <button key={a.clave} onClick={() => set({ [a.clave]: '' })} className="inline-flex animate-fade-in items-center gap-1.5 rounded-full bg-rs-raised px-2.5 py-1 text-rs-text transition hover:bg-rs-control">
              {a.texto}<X size={11} className="text-rs-muted" />
            </button>
          ))}
          <button onClick={() => { setQ(''); set({ q: '', estado: '', tipo: '', turno: '', ubic: '', rrpp: '' }) }} className="ml-auto text-rs-lime transition hover:underline">Restablecer filtros</button>
        </div>
      )}
    </div>
  )
}
