'use client'

import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Barra, Contador } from '@/components/ui'

export function Tile({ valor, etiqueta, sub, color, subColor, i = 0 }: { valor: number; etiqueta: string; sub: string; color: string; subColor?: string; i?: number }) {
  return (
    <div className="reveal card card-hover p-4 sm:p-5" style={{ ['--i' as string]: i }}>
      <div className={'text-2xl font-bold tabular-nums sm:text-3xl ' + color}><Contador valor={valor} /></div>
      <div className="card-title mt-3">{etiqueta}</div>
      <div className={'mt-1 text-xs ' + (subColor ?? 'text-rs-muted/80')}>{sub}</div>
    </div>
  )
}

export interface FilaAforo { etiqueta: string; detalle: string; turno: string; usado: number; /** De `usado`, lo que ya está confirmado (el resto está por confirmar). */ confirmado?: number; maximo: number }

const CLAVE_AFORO_CONTRAIDO = 'rs:aforo-dia-contraido'
/** Con tantas filas o más, el cuadro arranca contraído (con muchas sedes la lista se hace muy larga); la última elección de cada persona se recuerda. */
const FILAS_PARA_ARRANCAR_CONTRAIDO = 14

/** Reglas de aforo del día con su ocupación, agrupadas por turno (franja horaria) y separadas por ubicación dentro de cada turno. La barra cambia de color al acercarse al tope. Se puede contraer: cerrado muestra un resumen. */
export function AforoLista({ filas, alerta = 90, totales = {} }: { filas: FilaAforo[]; alerta?: number; /** Personas del día por título de turno (todas las ubicaciones juntas). */ totales?: Record<string, { total: number; confirmadas: number }> }) {
  // las filas llegan ordenadas por turno: se juntan las consecutivas del mismo turno
  const turnos: { turno: string; filas: FilaAforo[] }[] = []
  for (const f of filas) {
    const ultimo = turnos[turnos.length - 1]
    if (ultimo && ultimo.turno === f.turno) ultimo.filas.push(f)
    else turnos.push({ turno: f.turno, filas: [f] })
  }
  const [abierto, setAbierto] = useState(filas.length < FILAS_PARA_ARRANCAR_CONTRAIDO)
  useEffect(() => { try { const g = localStorage.getItem(CLAVE_AFORO_CONTRAIDO); if (g === '1') setAbierto(false); else if (g === '0') setAbierto(true) } catch { /* sin almacenamiento: queda el valor por defecto */ } }, [])
  const alternar = () => setAbierto((a) => { const n = !a; try { localStorage.setItem(CLAVE_AFORO_CONTRAIDO, n ? '0' : '1') } catch { /* sin almacenamiento */ } return n })
  const hayPorConfirmar = filas.some((f) => f.confirmado !== undefined && f.confirmado < f.usado)
  const enAlerta = filas.filter((f) => Math.round((f.usado / f.maximo) * 100) >= alerta).length
  return (
    <div className="reveal card p-5" style={{ ['--i' as string]: 4 }}>
      <button type="button" onClick={alternar} aria-expanded={abierto} aria-controls="aforo-dia-detalle" className="flex w-full items-center justify-between gap-3 text-left">
        <span className="card-title">Aforo del día</span>
        <span className="flex items-center gap-2 text-xs text-rs-muted">
          {!abierto && <span className="tabular-nums">{filas.length} {filas.length === 1 ? 'ubicación' : 'ubicaciones'}{enAlerta > 0 && <span className="font-semibold text-rs-warn"> · {enAlerta} en alerta</span>}</span>}
          <ChevronDown size={16} className={'transition-transform ' + (abierto ? 'rotate-180' : '')} aria-hidden />
          <span className="sr-only">{abierto ? 'Contraer' : 'Expandir'}</span>
        </span>
      </button>
      <div id="aforo-dia-detalle" hidden={!abierto} className="mt-4 space-y-6">
        {hayPorConfirmar && (
          <div data-leyenda-aforo className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-rs-muted">
            <span className="inline-flex items-center gap-2"><span className="inline-block h-2 w-6 rounded-full bg-rs-lime" aria-hidden />Confirmadas</span>
            <span className="inline-flex items-center gap-2"><span className="inline-block h-2 w-6 shrink-0 rounded-full bg-rs-lime opacity-45" style={{ backgroundImage: 'repeating-linear-gradient(45deg, rgba(255,255,255,.45) 0 3px, transparent 3px 6px)' }} aria-hidden />Por confirmar (nuevas, pendientes de pago, en revisión): también ocupan lugar</span>
          </div>
        )}
        {turnos.map((t) => (
          <section key={t.turno}>
            <h3 className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 border-b border-rs-border pb-1.5 text-sm font-semibold tabular-nums">
              <span>{t.turno}</span>
              {t.turno in totales && <span data-total-turno={t.turno} className="text-xs font-semibold text-rs-lime">Total del turno: {totales[t.turno].total} {totales[t.turno].total === 1 ? 'persona' : 'personas'}{totales[t.turno].confirmadas < totales[t.turno].total && <span className="font-normal text-rs-muted"> · {totales[t.turno].confirmadas} confirmadas</span>}</span>}
            </h3>
            <ul className="space-y-4">
              {t.filas.map((f, i) => {
                const pct = Math.round((f.usado / f.maximo) * 100)
                const color = pct >= 100 ? 'bg-rs-danger' : pct >= alerta ? 'bg-rs-warn' : 'bg-rs-lime'
                return (
                  <li key={i}>
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                      <span className="font-medium">{f.detalle}</span>
                      <span className={'text-xs tabular-nums ' + (pct >= 100 ? 'text-rs-danger' : pct >= alerta ? 'text-rs-warn' : 'text-rs-muted')}>{f.confirmado ?? f.usado}{f.confirmado !== undefined && f.confirmado < f.usado && <> + {f.usado - f.confirmado} por confirmar</>} / {f.maximo} personas · {pct}%</span>
                    </div>
                    <Barra pct={f.confirmado !== undefined ? Math.round((f.confirmado / f.maximo) * 100) : pct} extra={f.confirmado !== undefined ? pct - Math.round((f.confirmado / f.maximo) * 100) : 0} className={color} />
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
