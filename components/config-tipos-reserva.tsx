'use client'

import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { guardarTiposReserva } from '@/app/(panel)/config-reservas-actions'
import { EstadoGuardado, useAutoGuardar } from '@/components/estado-guardado'
import DisponibilidadTipo from '@/components/disponibilidad-tipo'
import { claveDeTipo } from '@/lib/reservas-config'
import { REGLA_VACIA, type ReglaTipo } from '@/lib/tipos-disponibilidad'

export interface FilaTipo extends ReglaTipo { clave: string; etiqueta: string; activo: boolean; usos: number; sinConfigurar?: boolean }

/** Catálogo de tipos de reserva: nombre que se ve, activo y orden. Los tipos con reservas no se borran, se desactivan. */
export default function ConfigTiposReserva({ inicial, hoy, turnos }: { inicial: FilaTipo[]; hoy: string; turnos: string[] }) {
  const [filas, setFilas] = useState<FilaTipo[]>(inicial)
  const [nuevo, setNuevo] = useState('')
  // los tipos que ya estaban desactivados y tienen reservas (historial) se guardan en una sección aparte para no ensuciar la lista; si se reactivan, vuelven a la lista
  const [archivados] = useState(() => new Set(inicial.filter((f) => !f.activo && f.usos > 0).map((f) => f.clave)))
  const oculto = (f: FilaTipo) => archivados.has(f.clave) && !f.activo
  const cambiar = (i: number, c: Partial<FilaTipo>) => setFilas((f) => f.map((x, k) => (k === i ? { ...x, ...c } : x)))
  // el vecino visible hacia ese lado (saltea los tipos de la sección de desactivados)
  const vecino = (fs: FilaTipo[], i: number, d: -1 | 1) => { for (let j = i + d; j >= 0 && j < fs.length; j += d) if (!oculto(fs[j])) return j; return -1 }
  const mover = (i: number, d: -1 | 1) => setFilas((f) => { const j = vecino(f, i, d); if (j < 0) return f; const c = [...f];[c[i], c[j]] = [c[j], c[i]]; return c })
  const agregar = () => {
    const nombre = nuevo.trim(); if (!nombre) return
    let clave = claveDeTipo(nombre); const base = clave; let n = 2
    while (filas.some((f) => f.clave === clave)) clave = `${base}_${n++}`.slice(0, 40)
    setFilas([...filas, { ...REGLA_VACIA, clave, etiqueta: nombre, activo: true, usos: 0 }]); setNuevo('')
  }
  // se guarda solo: al cambiar un nombre, un tilde, el orden, los días o al agregar o quitar un tipo
  const { estado, error } = useAutoGuardar(JSON.stringify(filas), () => guardarTiposReserva(filas.map((f) => ({ clave: f.clave, etiqueta: f.etiqueta, activo: f.activo, modo: f.modo, dias_semana: f.dias_semana, fechas: f.fechas, desde: f.desde, hasta: f.hasta, fechas_extra: f.fechas_extra, fechas_excluidas: f.fechas_excluidas, turnos: f.turnos }))))

  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {filas.map((f, i) => oculto(f) ? null : (
          <li key={f.clave} className="flex flex-wrap items-center gap-2 rounded-md border border-rs-border/60 bg-rs-raised/30 px-2.5 py-2">
            <div className="flex flex-col"><button type="button" onClick={() => mover(i, -1)} disabled={vecino(filas, i, -1) < 0} aria-label="Subir" className="text-rs-muted hover:text-rs-lime disabled:opacity-30"><ArrowUp size={13} /></button><button type="button" onClick={() => mover(i, 1)} disabled={vecino(filas, i, 1) < 0} aria-label="Bajar" className="text-rs-muted hover:text-rs-lime disabled:opacity-30"><ArrowDown size={13} /></button></div>
            <input value={f.etiqueta} onChange={(e) => cambiar(i, { etiqueta: e.target.value })} maxLength={40} aria-label={`Nombre del tipo ${f.clave}`} className="input min-w-[160px] flex-1" />
            <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={f.activo} onChange={(e) => cambiar(i, { activo: e.target.checked })} className="h-4 w-4 accent-[#c8e62b]" />Activo</label>
            <span className="w-28 text-xs text-rs-muted">{f.sinConfigurar ? 'Sin configurar · ' : ''}{f.usos > 0 ? `${f.usos} reserva${f.usos > 1 ? 's' : ''}` : 'sin uso'}</span>
            <button type="button" onClick={() => setFilas(filas.filter((_, k) => k !== i))} aria-label={`Quitar ${f.etiqueta}`} title={f.usos > 0 ? 'Tiene reservas: al guardar pasa a “Tipos desactivados” en lugar de borrarse' : 'Quitar'} className="btn btn-sm btn-danger"><Trash2 size={13} /></button>
            <div className="basis-full pl-6"><DisponibilidadTipo idBase={f.clave} etiqueta={f.etiqueta} regla={f} turnos={turnos} hoy={hoy} onChange={(c) => cambiar(i, c)} /></div>
          </li>
        ))}
      </ul>
      {filas.some(oculto) && (
        <details className="rounded-md border border-rs-border/60 bg-rs-raised/20 px-3 py-2" data-tipos-desactivados>
          <summary className="cursor-pointer text-sm font-medium text-rs-muted">Tipos desactivados ({filas.filter(oculto).length})</summary>
          <p className="mt-2 text-xs text-rs-muted">Ya no se ofrecen en el sitio ni al cargar reservas, pero tienen reservas guardadas y por eso no se borran: así esas reservas siguen mostrando su nombre en el panel, las métricas y las fichas de clientes. Para volver a ofrecer uno, tildá “Activo”.</p>
          <ul className="mt-2 space-y-1.5">
            {filas.map((f, i) => !oculto(f) ? null : (
              <li key={f.clave} className="flex flex-wrap items-center gap-2 rounded-md border border-rs-border/50 px-2.5 py-1.5">
                <input value={f.etiqueta} onChange={(e) => cambiar(i, { etiqueta: e.target.value })} maxLength={40} aria-label={`Nombre del tipo ${f.clave}`} className="input min-w-[160px] flex-1" />
                <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={f.activo} onChange={(e) => cambiar(i, { activo: e.target.checked })} className="h-4 w-4 accent-[#c8e62b]" />Activo</label>
                <span className="w-28 text-xs text-rs-muted">{f.usos} reserva{f.usos > 1 ? 's' : ''}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[200px] flex-1"><label className="label" htmlFor="tipo_nuevo">Agregar un tipo</label><input id="tipo_nuevo" value={nuevo} onChange={(e) => setNuevo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregar() } }} maxLength={40} placeholder="Ej. Cena de empresa" className="input w-full" /></div>
        <button type="button" onClick={agregar} className="btn"><Plus size={14} />Agregar</button>
      </div>
      <EstadoGuardado estado={estado} error={error} />
      <p className="text-xs text-rs-muted">El nombre es lo que ven tu equipo y tus clientes (en el sitio de reservas y en los avisos). “Disponible” limita en qué días se ofrece cada tipo en el sitio de reservas (por ejemplo, Cena show solo viernes y sábados, o solo el 31/12). Con “Todos los días” o “Ciertos días de la semana” también podés fijar un período (desde / hasta), sumar días extra y sacar días puntuales. Si el sitio tiene turnos, también podés elegir en cuáles se ofrece (por ejemplo, el miércoles solo en la cena). Los tipos desactivados no se ofrecen al cargar reservas ni en el sitio, pero las reservas que ya los tienen siguen mostrándose: los que tienen reservas quedan en “Tipos desactivados”, al final de la lista. Si el bot crea una reserva con un tipo nuevo, aparece acá como “Sin configurar” para que le pongas nombre.</p>
    </div>
  )
}
