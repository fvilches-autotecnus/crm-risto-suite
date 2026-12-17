'use client'

import { useEffect, useMemo, useState } from 'react'
import { Layers } from 'lucide-react'
import type { PorTipo } from '@/lib/metricas'

const pct = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 1000) / 10 : 0)
const fmtPct = (n: number) => n.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'
const num = (n: number) => n.toLocaleString('es-AR')

/**
 * Monitor de tipos de reserva: se tildan los tipos que interesan y muestra cuántas personas (y reservas) representan
 * del total del período, y de ellas cuántas ya están confirmadas. No cuenta las reservas canceladas.
 */
export default function MonitorTipos({ tipos, etiquetas, rotulo, claveGuardado }: { tipos: PorTipo[]; etiquetas: Record<string, string>; rotulo: string; claveGuardado: string }) {
  const todos = useMemo(() => tipos.map((t) => t.tipo), [tipos])
  const [sel, setSel] = useState<string[]>(todos)

  // la última elección se recuerda en este navegador; se guardan los DESTILDADOS, así un tipo nuevo en otro período aparece tildado
  useEffect(() => {
    try {
      const g = JSON.parse(localStorage.getItem(claveGuardado) ?? 'null')
      if (Array.isArray(g)) setSel(todos.filter((t) => !g.includes(t)))
      else setSel(todos)
    } catch { setSel(todos) }
  }, [claveGuardado, todos])
  const cambiar = (nuevo: string[]) => { setSel(nuevo); try { localStorage.setItem(claveGuardado, JSON.stringify(todos.filter((t) => !nuevo.includes(t)))) } catch { /* nada */ } }
  const alternar = (t: string) => cambiar(sel.includes(t) ? sel.filter((x) => x !== t) : [...sel, t])

  const total = useMemo(() => tipos.reduce((a, t) => ({ r: a.r + t.reservas, p: a.p + t.personas }), { r: 0, p: 0 }), [tipos])
  const elegidos = tipos.filter((t) => sel.includes(t.tipo))
  const s = elegidos.reduce((a, t) => ({ r: a.r + t.reservas, p: a.p + t.personas, rc: a.rc + t.reservasConfirmadas, pc: a.pc + t.personasConfirmadas }), { r: 0, p: 0, rc: 0, pc: 0 })
  const nombre = (t: string) => (t === 'sin_tipo' ? 'Sin tipo' : etiquetas[t] ?? t.charAt(0).toUpperCase() + t.slice(1).replace(/_/g, ' '))

  return (
    <section className="reveal card p-5" style={{ ['--i' as string]: 7 }} aria-label="Monitor de tipos de reserva">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="card-title flex items-center gap-2"><Layers size={15} className="text-rs-lime" />Monitor por tipo de reserva — {rotulo}</h2>
          <p className="mt-1 text-xs text-rs-muted">Tildá los tipos que quieras ver juntos. No cuenta las reservas canceladas.</p>
        </div>
        <div className="flex gap-2 text-xs">
          <button type="button" onClick={() => cambiar(todos)} className="rounded-full border border-rs-control px-3 py-1 text-rs-muted transition hover:border-rs-lime/40 hover:text-rs-text">Todos</button>
          <button type="button" onClick={() => cambiar([])} className="rounded-full border border-rs-control px-3 py-1 text-rs-muted transition hover:border-rs-lime/40 hover:text-rs-text">Ninguno</button>
        </div>
      </div>

      {tipos.length === 0 ? (
        <p className="py-8 text-center text-sm text-rs-muted">No hay reservas en este período.</p>
      ) : (
        <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div className="min-w-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-rs-muted">
                  <th className="py-2 pr-2 font-semibold">Tipo</th>
                  <th className="px-2 text-right font-semibold">Personas</th>
                  <th className="px-2 text-right font-semibold">% del total</th>
                  <th className="px-2 text-right font-semibold">Reservas</th>
                  <th className="pl-2 text-right font-semibold">Confirmadas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rs-border/60">
                {tipos.map((t) => {
                  const on = sel.includes(t.tipo)
                  return (
                    <tr key={t.tipo} className={on ? '' : 'opacity-50'}>
                      <td className="py-2 pr-2">
                        <label className="flex cursor-pointer items-center gap-2 font-medium">
                          <input type="checkbox" checked={on} onChange={() => alternar(t.tipo)} className="h-4 w-4 shrink-0 accent-[rgb(var(--rs-lime))]" />
                          <span className="min-w-0 truncate">{nombre(t.tipo)}</span>
                        </label>
                      </td>
                      <td className="px-2 text-right tabular-nums font-semibold">{num(t.personas)}</td>
                      <td className="px-2 text-right tabular-nums text-rs-muted">{fmtPct(pct(t.personas, total.p))}</td>
                      <td className="px-2 text-right tabular-nums">{num(t.reservas)}</td>
                      <td className="pl-2 text-right tabular-nums"><span className="text-rs-ok">{num(t.personasConfirmadas)}</span> <span className="text-xs text-rs-muted">pers.</span></td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-rs-border text-xs text-rs-muted">
                  <td className="py-2 pr-2">Total del período</td>
                  <td className="px-2 text-right tabular-nums">{num(total.p)}</td>
                  <td className="px-2 text-right">100%</td>
                  <td className="px-2 text-right tabular-nums">{num(total.r)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="min-w-0 rounded-xl border border-rs-border bg-rs-raised/30 p-4" aria-live="polite">
            {sel.length === 0 || s.r === 0 ? (
              <p className="py-6 text-center text-sm text-rs-muted">Tildá al menos un tipo para ver el resumen.</p>
            ) : (
              <>
                <div className="text-xs font-semibold uppercase tracking-wide text-rs-muted">{elegidos.length === tipos.length ? 'Todos los tipos' : elegidos.map((t) => nombre(t.tipo)).join(' + ')}</div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-4xl font-bold tabular-nums text-rs-lime">{num(s.p)}</span>
                  <span className="text-sm text-rs-muted">personas</span>
                </div>
                <p className="mt-1 text-sm"><span className="font-semibold tabular-nums">{fmtPct(pct(s.p, total.p))}</span> <span className="text-rs-muted">de las {num(total.p)} personas del período</span></p>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-rs-raised" role="img" aria-label={`${fmtPct(pct(s.p, total.p))} de las personas`}>
                  <div className="h-full rounded-full bg-rs-lime" style={{ width: `${pct(s.p, total.p)}%` }} />
                </div>
                <p className="mt-2 text-xs text-rs-muted">En {num(s.r)} reserva{s.r === 1 ? '' : 's'} ({fmtPct(pct(s.r, total.r))} de las {num(total.r)} del período).</p>

                <div className="mt-4 border-t border-rs-border pt-4">
                  <div className="text-xs font-semibold uppercase tracking-wide text-rs-muted">De esas personas, confirmadas</div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-3xl font-bold tabular-nums text-rs-ok">{num(s.pc)}</span>
                    <span className="text-sm text-rs-muted">de {num(s.p)} · <span className="font-semibold text-rs-text">{fmtPct(pct(s.pc, s.p))}</span></span>
                  </div>
                  <div className="mt-2 flex h-2 w-full gap-[2px] overflow-hidden rounded-full bg-rs-raised" role="img" aria-label={`${s.pc} de ${s.p} personas confirmadas`}>
                    <div className="h-full rounded-full bg-rs-ok" style={{ width: `${pct(s.pc, s.p)}%` }} />
                  </div>
                  <p className="mt-2 text-xs text-rs-muted">{num(s.rc)} de {num(s.r)} reserva{s.r === 1 ? '' : 's'} confirmada{s.rc === 1 ? '' : 's'}. Las {num(s.p - s.pc)} personas restantes no están confirmadas (por confirmar, con pago pendiente o que no asistieron).</p>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
