import Link from 'next/link'
import { Route } from 'lucide-react'
import type { PorFuente } from '@/lib/metricas'

const pct = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 1000) / 10 : 0)
const fmtPct = (n: number) => n.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'
const num = (n: number) => n.toLocaleString('es-AR')

/** De dónde vienen las reservas del período: una fila por enlace guardado (y por difusión), y al final lo que entró sin enlace. */
export default function CuadroOrigen({ datos, fuentes, rotulo }: { datos: PorFuente[]; fuentes: { nombre: string; codigo: string }[]; rotulo: string }) {
  const vacio = { reservas: 0, personas: 0, reservasConfirmadas: 0, personasConfirmadas: 0 }
  const por = new Map(datos.map((d) => [d.codigo, d]))
  const guardadas = new Set(fuentes.map((f) => f.codigo))
  const orden = (a: { personas: number; reservas: number }, b: { personas: number; reservas: number }) => b.personas - a.personas || b.reservas - a.reservas
  const filas = [
    ...fuentes.map((f) => ({ ...vacio, ...por.get(f.codigo), codigo: f.codigo, nombre: f.nombre })),
    ...datos.filter((d) => d.codigo && !guardadas.has(d.codigo)).map((d) => ({ ...d, nombre: `${d.codigo} (difusión)` })),
  ].sort(orden)
  const sin = { ...vacio, ...por.get(''), codigo: '', nombre: 'Sin identificar' }
  const total = datos.reduce((a, d) => ({ r: a.r + d.reservas, p: a.p + d.personas, pc: a.pc + d.personasConfirmadas }), { r: 0, p: 0, pc: 0 })

  return (
    <section className="reveal card p-5" style={{ ['--i' as string]: 7 }} aria-label="De dónde vienen las reservas">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="card-title flex items-center gap-2"><Route size={15} className="text-rs-lime" />De dónde vienen las reservas — {rotulo}</h2>
          <p className="mt-1 text-xs text-rs-muted">Según el enlace por el que entró cada una. No cuenta las canceladas.</p>
        </div>
        <Link href="/configuracion#fuentes" className="text-xs text-rs-muted underline-offset-2 hover:text-rs-lime hover:underline">Administrar enlaces</Link>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-rs-muted">
              <th className="py-2 pr-2 font-semibold">Origen</th>
              <th className="px-2 text-right font-semibold">Reservas</th>
              <th className="px-2 text-right font-semibold">Personas</th>
              <th className="w-[34%] px-2 font-semibold">% de las personas</th>
              <th className="pl-2 text-right font-semibold">Confirmadas</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rs-border/60">
            {[...filas, sin].map((f) => (
              <tr key={f.codigo || '-'} className={f.codigo ? '' : 'text-rs-muted'} data-origen={f.codigo}>
                <td className="py-2 pr-2 font-medium">{f.nombre}</td>
                <td className="px-2 text-right tabular-nums">{num(f.reservas)}</td>
                <td className="px-2 text-right font-semibold tabular-nums">{num(f.personas)}</td>
                <td className="px-2">
                  <div className="flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-rs-raised" aria-hidden="true"><div className={'h-full rounded-full ' + (f.codigo ? 'bg-rs-lime' : 'bg-rs-muted/50')} style={{ width: `${pct(f.personas, total.p)}%` }} /></div>
                    <span className="w-14 shrink-0 text-right text-xs tabular-nums">{fmtPct(pct(f.personas, total.p))}</span>
                  </div>
                </td>
                <td className="pl-2 text-right tabular-nums"><span className="text-rs-ok">{num(f.personasConfirmadas)}</span> <span className="text-xs text-rs-muted">pers.</span></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-rs-border text-xs text-rs-muted">
              <td className="py-2 pr-2">Total del período</td>
              <td className="px-2 text-right tabular-nums">{num(total.r)}</td>
              <td className="px-2 text-right tabular-nums">{num(total.p)}</td>
              <td />
              <td className="pl-2 text-right tabular-nums">{num(total.pc)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}
