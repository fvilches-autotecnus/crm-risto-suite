'use client'

import { FechaInput } from '@/components/inputs'
import { DIAS_SEMANA } from '@/lib/dias'
import { fechaCorta } from '@/lib/fechas'
import { resumenRegla, type ModoTipo, type ReglaTipo } from '@/lib/tipos-disponibilidad'

export type { ModoTipo }

function ListaFechas({ id, fechas, vacio, quitar, agregar, hoy, deshabilitado, clase }: { id: string; fechas: string[]; vacio: string; quitar: string; agregar: (f: string) => void; hoy: string; deshabilitado?: boolean; clase: string }) {
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {[...fechas].sort().map((d) => (
          <span key={d} className={'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs tabular-nums ' + clase}>{fechaCorta(d)}<button type="button" disabled={deshabilitado} aria-label={`${quitar} el ${fechaCorta(d)}`} onClick={() => agregar('-' + d)} className="text-rs-muted hover:text-rs-danger">×</button></span>
        ))}
        {fechas.length === 0 && <span className="text-xs text-rs-muted">{vacio}</span>}
      </div>
      {!deshabilitado && <div className="flex items-center gap-2"><FechaInput id={id} value="" min={hoy} onChange={(v) => { if (v && !fechas.includes(v)) agregar(v) }} className="w-40" /><span className="text-xs text-rs-muted">Elegí una fecha para sumarla</span></div>}
    </div>
  )
}

/**
 * En qué días se ofrece un tipo de reserva: todos, ciertos días de la semana o fechas particulares.
 * Con "todos" o "ciertos días" se puede acotar a un período (desde / hasta), sumar días sueltos y sacar días puntuales.
 */
export default function DisponibilidadTipo({ idBase, etiqueta, regla, turnos = [], hoy, deshabilitado, onChange }: { idBase: string; etiqueta: string; regla: ReglaTipo; /** Nombres de los turnos del sitio (si hay). */ turnos?: string[]; hoy: string; deshabilitado?: boolean; onChange: (c: Partial<ReglaTipo>) => void }) {
  const { modo, dias_semana: dias, fechas, desde, hasta, fechas_extra: extra, fechas_excluidas: excl, turnos: sel } = regla
  const huerfanos = sel.filter((x) => !turnos.some((t) => t.toLowerCase() === x.toLowerCase()))   // turnos elegidos que ya no existen en el sitio (se renombraron o se borraron)
  const conExtras = !!desde || !!hasta || extra.length > 0 || excl.length > 0
  // las listas de fechas devuelven "-AAAA-MM-DD" para quitar y "AAAA-MM-DD" para sumar
  const editar = (lista: string[], x: string) => (x.startsWith('-') ? lista.filter((f) => f !== x.slice(1)) : [...lista, x])
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs text-rs-muted" htmlFor={`disp_${idBase}`}>Disponible</label>
        <select id={`disp_${idBase}`} value={modo} disabled={deshabilitado} onChange={(e) => onChange({ modo: e.target.value as ModoTipo })} className="input h-8 py-0 text-sm">
          <option value="siempre">Todos los días</option>
          <option value="semana">Ciertos días de la semana</option>
          <option value="fechas">Fechas particulares</option>
        </select>
      </div>
      {modo === 'semana' && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Días del tipo ${etiqueta}`}>
          {DIAS_SEMANA.map((d) => (
            <label key={d.n} className={'inline-flex h-8 cursor-pointer items-center rounded-full border px-3 text-xs font-medium transition ' + (dias.includes(d.n) ? 'border-rs-lime/70 bg-rs-lime/15 font-semibold text-rs-lime' : 'border-rs-control text-rs-muted hover:border-rs-lime/40')}>
              <input type="checkbox" className="sr-only" aria-label={d.l} disabled={deshabilitado} checked={dias.includes(d.n)} onChange={() => onChange({ dias_semana: dias.includes(d.n) ? dias.filter((x) => x !== d.n) : [...dias, d.n] })} />{d.c}
            </label>
          ))}
        </div>
      )}
      {modo === 'fechas' && <ListaFechas id={`fecha_${idBase}`} fechas={fechas} vacio="Todavía no hay fechas." quitar="Quitar" agregar={(x) => onChange({ fechas: editar(fechas, x) })} hoy={hoy} deshabilitado={deshabilitado} clase="border-rs-lime/40 bg-rs-lime/10" />}
      {modo !== 'fechas' && (
        <details className="rounded-md border border-rs-border/50 bg-rs-raised/20 px-2.5 py-1.5" open={conExtras}>
          <summary className="cursor-pointer text-xs font-medium text-rs-muted">Período, días extra y excepciones{conExtras ? ' · configurado' : ' (opcional)'}</summary>
          <div className="mt-2 space-y-3">
            <div className="space-y-1">
              <p className="text-xs font-medium">Período en que se ofrece</p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-rs-muted">Desde</span><FechaInput id={`desde_${idBase}`} value={desde ?? ''} onChange={(v) => onChange({ desde: v || null })} className="w-40" />
                <span className="text-xs text-rs-muted">hasta</span><FechaInput id={`hasta_${idBase}`} value={hasta ?? ''} min={desde ?? undefined} onChange={(v) => onChange({ hasta: v || null })} className="w-40" />
                {(desde || hasta) && !deshabilitado && <button type="button" onClick={() => onChange({ desde: null, hasta: null })} className="text-xs text-rs-muted underline hover:text-rs-danger">Quitar el período</button>}
              </div>
              <p className="text-xs text-rs-muted">Fuera de esas fechas no se ofrece. Dejá vacío “hasta” si no tiene fin, o “desde” si ya empezó.</p>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium">Días extra</p>
              <ListaFechas id={`extra_${idBase}`} fechas={extra} vacio="Ninguno." quitar="Quitar" agregar={(x) => onChange({ fechas_extra: editar(extra, x) })} hoy={hoy} deshabilitado={deshabilitado} clase="border-rs-lime/40 bg-rs-lime/10" />
              <p className="text-xs text-rs-muted">Se ofrece ese día aunque no sea uno de los días de la regla ni esté dentro del período (por ejemplo, el 31/12).</p>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium">Excepciones</p>
              <ListaFechas id={`excl_${idBase}`} fechas={excl} vacio="Ninguna." quitar="Quitar la excepción de" agregar={(x) => onChange({ fechas_excluidas: editar(excl, x) })} hoy={hoy} deshabilitado={deshabilitado} clase="border-rs-danger/40 bg-rs-danger/10" />
              <p className="text-xs text-rs-muted">Ese día no se ofrece, aunque la regla lo incluya.</p>
            </div>
          </div>
        </details>
      )}
      {(turnos.length > 0 || sel.length > 0) && (
        <div className="space-y-1" data-tipo-turnos={idBase}>
          <p className="text-xs text-rs-muted">Turnos en que se ofrece {sel.length === 0 ? '(ninguno marcado = en todos)' : ''}</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Turnos del tipo ${etiqueta}`}>
            {[...turnos, ...huerfanos].map((t) => {
              const on = sel.some((x) => x.toLowerCase() === t.toLowerCase())
              return (
                <label key={t} className={'inline-flex h-8 cursor-pointer items-center rounded-full border px-3 text-xs font-medium transition ' + (on ? 'border-rs-lime/70 bg-rs-lime/15 font-semibold text-rs-lime' : 'border-rs-control text-rs-muted hover:border-rs-lime/40')}>
                  <input type="checkbox" className="sr-only" aria-label={t} disabled={deshabilitado} checked={on} onChange={() => onChange({ turnos: on ? sel.filter((x) => x.toLowerCase() !== t.toLowerCase()) : [...sel, t] })} />{t}
                </label>
              )
            })}
          </div>
          {huerfanos.length > 0 && <p className="text-xs text-rs-danger">{huerfanos.join(', ')}: ese turno ya no existe en el sitio. Mientras siga marcado, este tipo no se ofrece los días en que haya turnos.</p>}
        </div>
      )}
      {conExtras && modo !== 'fechas' && <p className="text-xs text-rs-muted">Resumen: {resumenRegla(regla)}.</p>}
    </div>
  )
}
