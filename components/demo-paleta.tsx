'use client'

import { useEffect, useState } from 'react'
import { Palette, RotateCcw } from 'lucide-react'
import { MARCA_VACIA, variablesMarca } from '@/lib/marca'

/** Colores elegidos para el CRM de la demo: fondo (oscuro o claro) y acento (botones y resaltados). Todo lo demás sale de mezclarlos. */
export interface PaletaCrm { fondo: string | null; acento: string | null }

export const PALETAS: { nombre: string; fondo: string; acento: string }[] = [
  { nombre: 'Verde bosque', fondo: '#10210f', acento: '#8fd16b' },
  { nombre: 'Azul noche', fondo: '#0f1a2e', acento: '#5aa9ff' },
  { nombre: 'Bordó', fondo: '#2a0f16', acento: '#ff7a8a' },
  { nombre: 'Café', fondo: '#241811', acento: '#e0a458' },
  { nombre: 'Violeta', fondo: '#1b1230', acento: '#b79cff' },
  { nombre: 'Crema (claro)', fondo: '#f4ecd8', acento: '#2f5d3a' },
]

/** Las variables CSS del CRM (rs-*) para esa paleta, o null si no hay colores elegidos. */
export const variablesPaleta = (p: PaletaCrm | null) => (p && (p.fondo || p.acento) ? variablesMarca({ ...MARCA_VACIA, color_fondo: p.fondo, color_acento: p.acento }) : null)

export default function DemoPaleta({ valor, onCambio }: { valor: PaletaCrm | null; onCambio: (p: PaletaCrm | null) => void }) {
  const [abierto, setAbierto] = useState(false)
  useEffect(() => {
    if (!abierto) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false) }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [abierto])
  const fondo = valor?.fondo ?? '#0a1100', acento = valor?.acento ?? '#c8e62b'
  return (
    <div className="relative">
      <button type="button" onClick={() => setAbierto((a) => !a)} aria-expanded={abierto} className="btn btn-sm h-8 px-3" title="Cambia los colores del CRM de la demo (no afecta a ningún negocio real)"><Palette size={14} />Colores del CRM</button>
      {abierto && (
        <div role="dialog" aria-label="Colores del CRM" className="absolute right-0 z-30 mt-2 w-72 space-y-3 rounded-rs border border-rs-control bg-rs-card p-3 shadow-2xl">
          <div className="flex flex-wrap gap-1.5">
            {PALETAS.map((p) => (
              <button key={p.nombre} type="button" onClick={() => onCambio({ fondo: p.fondo, acento: p.acento })} title={p.nombre} aria-label={p.nombre}
                className="flex h-8 items-center gap-1 rounded-full border border-rs-control px-2 text-[12px] hover:bg-rs-raised">
                <span className="h-4 w-4 rounded-full border border-white/20" style={{ background: p.fondo }} /><span className="h-4 w-4 rounded-full border border-white/20" style={{ background: p.acento }} />{p.nombre}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs text-rs-muted">
            <label className="space-y-1"><span>Fondo</span><input type="color" value={fondo} onChange={(e) => onCambio({ fondo: e.target.value, acento: valor?.acento ?? null })} className="block h-9 w-full cursor-pointer rounded border border-rs-control bg-transparent" /></label>
            <label className="space-y-1"><span>Acento</span><input type="color" value={acento} onChange={(e) => onCambio({ fondo: valor?.fondo ?? null, acento: e.target.value })} className="block h-9 w-full cursor-pointer rounded border border-rs-control bg-transparent" /></label>
          </div>
          <button type="button" onClick={() => onCambio(null)} className="btn btn-sm w-full"><RotateCcw size={13} />Colores de Risto Suite</button>
        </div>
      )}
    </div>
  )
}
