'use client'

import { useState } from 'react'
import { guardarTiposSede } from '@/app/(panel)/config-sedes-actions'
import DisponibilidadTipo from '@/components/disponibilidad-tipo'
import { EstadoGuardado, useAutoGuardar } from '@/components/estado-guardado'
import type { TipoSedeOv } from '@/lib/config-sedes'
import { resumenRegla, type ReglaTipo } from '@/lib/tipos-disponibilidad'

export interface TipoBase extends ReglaTipo { clave: string; etiqueta: string; activo: boolean }


/** Tipos de reserva de UNA sede: cada tipo hereda lo del negocio o se personaliza (si la sede lo ofrece y en qué días). */
export default function ConfigTiposSede({ sedeId, base, overrides, hoy, turnos }: { sedeId: string; base: TipoBase[]; overrides: Record<string, TipoSedeOv>; hoy: string; turnos: string[] }) {
  const [filas, setFilas] = useState(() => Object.fromEntries(base.map((b) => {
    const o = overrides[b.clave]
    const r: ReglaTipo = {
      modo: o?.modo ?? b.modo, dias_semana: o?.dias_semana ?? b.dias_semana, fechas: o?.fechas ?? b.fechas,
      desde: o && 'desde' in o ? o.desde ?? null : b.desde, hasta: o && 'hasta' in o ? o.hasta ?? null : b.hasta,
      fechas_extra: o?.fechas_extra ?? b.fechas_extra, fechas_excluidas: o?.fechas_excluidas ?? b.fechas_excluidas, turnos: o?.turnos ?? b.turnos,
    }
    return [b.clave, { propio: !!o, activo: o?.activo !== false && b.activo, ...r }]
  })))
  const cambiar = (c: string, x: Partial<(typeof filas)[string]>) => setFilas((f) => ({ ...f, [c]: { ...f[c], ...x } }))
  // se guarda solo: al personalizar un tipo, activarlo o cambiar en qué días se ofrece
  const { estado, error } = useAutoGuardar(JSON.stringify(filas), () => {
    const ov: Record<string, TipoSedeOv> = {}
    for (const b of base) {
      const f = filas[b.clave]; if (!f.propio) continue
      // al personalizar, se guarda la regla completa de la sede (también el período y las listas vacías: así no quedan pegados los del negocio)
      ov[b.clave] = {
        ...(f.activo ? {} : { activo: false }), modo: f.modo, turnos: f.turnos,
        ...(f.modo === 'semana' ? { dias_semana: f.dias_semana } : f.modo === 'fechas' ? { fechas: f.fechas } : {}),
        ...(f.modo === 'fechas' ? { desde: null, hasta: null, fechas_extra: [], fechas_excluidas: [] } : { desde: f.desde, hasta: f.hasta, fechas_extra: f.fechas_extra, fechas_excluidas: f.fechas_excluidas }),
      }
    }
    return guardarTiposSede(sedeId, ov)
  })
  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {base.map((b) => {
          const f = filas[b.clave]
          return (
            <li key={b.clave} className={'space-y-2 rounded-md border px-3 py-2 ' + (f.propio ? 'border-rs-lime/40 bg-rs-lime/5' : 'border-rs-border/60 bg-rs-raised/30')} data-tipo-sede={b.clave}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{b.etiqueta}</span>
                <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={f.propio} onChange={(e) => cambiar(b.clave, { propio: e.target.checked })} aria-label={`Personalizar ${b.etiqueta} para esta sede`} className="h-4 w-4 accent-[#c8e62b]" />Personalizar para esta sede</label>
              </div>
              {!f.propio ? <p className="text-xs text-rs-muted">Como el negocio: {b.activo ? 'se ofrece' : 'no se ofrece'}, {resumenRegla(b).toLowerCase()}.</p> : (
                <div className="space-y-2">
                  <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={f.activo} onChange={(e) => cambiar(b.clave, { activo: e.target.checked })} className="h-4 w-4 accent-[#c8e62b]" />Esta sede lo ofrece</label>
                  {f.activo && <DisponibilidadTipo idBase={b.clave} etiqueta={b.etiqueta} regla={f} turnos={turnos} hoy={hoy} onChange={(c) => cambiar(b.clave, c)} />}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3"><EstadoGuardado estado={estado} error={error} /><p className="text-xs text-rs-muted">Lo que no personalices sigue a Configuración del negocio. Los nombres y el orden se cambian para todo el negocio.</p></div>
    </div>
  )
}
