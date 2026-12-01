'use client'

import { Fragment, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, CircleAlert, CircleCheck, CircleX, Minus, Settings } from 'lucide-react'
import { cambiarNegocio } from '@/app/(panel)/actions'
import { fechaHoraCorta } from '@/lib/fechas'
import type { FilaSemaforo, Nivel } from '@/lib/semaforo-integraciones'

const NIVEL: Record<Nivel, { txt: string; cls: string; fondo: string; Icono: typeof CircleCheck }> = {
  falta: { txt: 'Falta algo', cls: 'text-rs-danger', fondo: 'bg-rs-danger/15', Icono: CircleX },
  atencion: { txt: 'Revisar', cls: 'text-rs-warn', fondo: 'bg-rs-warn/15', Icono: CircleAlert },
  ok: { txt: 'Todo en orden', cls: 'text-rs-ok', fondo: 'bg-rs-ok/15', Icono: CircleCheck },
  na: { txt: 'No aplica', cls: 'text-rs-muted', fondo: 'bg-rs-raised', Icono: Minus },
}

/** Ícono + color: el estado no depende solo del color. */
function Punto({ nivel, titulo }: { nivel: Nivel; titulo: string }) {
  const { cls, txt, Icono } = NIVEL[nivel]
  return <span className={'inline-flex ' + cls} title={`${titulo}: ${txt}`} role="img" aria-label={`${titulo}: ${txt}`}><Icono size={18} /></span>
}

function IrAConfiguracion({ id }: { id: string }) {
  const router = useRouter()
  return (
    <form action={async (fd) => { await cambiarNegocio(fd); router.push('/configuracion') }}>
      <input type="hidden" name="negocio_id" value={id} />
      <button className="btn btn-sm"><Settings size={13} /> Abrir su configuración</button>
    </form>
  )
}

/** Los cinco chequeos de un negocio con su texto, más el acceso a su configuración. */
function Detalle({ f }: { f: FilaSemaforo }) {
  return (
    <>
      <ul className="space-y-2">
        {f.chequeos.map((c) => {
          const { cls, Icono } = NIVEL[c.nivel]
          return (
            <li key={c.clave} className="flex gap-2.5 text-sm">
              <Icono size={16} className={'mt-0.5 shrink-0 ' + cls} aria-hidden />
              <div className="min-w-0">
                <span className="font-medium">{c.titulo}</span><span className="text-rs-muted"> · {c.texto}</span>
                {c.detalle.length > 0 && <ul className="mt-0.5 space-y-0.5 text-xs text-rs-muted">{c.detalle.map((d) => <li key={d}>{d}</li>)}</ul>}
              </div>
            </li>
          )
        })}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <IrAConfiguracion id={f.id} />
        <span className="text-xs text-rs-muted">{f.ultimaReserva ? `Última reserva cargada: ${fechaHoraCorta(f.ultimaReserva)}` : 'Todavía no tiene reservas'}</span>
      </div>
    </>
  )
}

const FILTROS = [
  { v: 'todos', t: 'Todos' },
  { v: 'pendientes', t: 'Con pendientes' },
  { v: 'falta', t: 'Solo los que fallan' },
] as const
type Filtro = (typeof FILTROS)[number]['v']

export default function SemaforoIntegraciones({ filas }: { filas: FilaSemaforo[] }) {
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set())
  const conteo = (n: Nivel) => filas.filter((f) => f.activo && f.nivel === n).length
  const visibles = filas.filter((f) => filtro === 'todos' || (filtro === 'pendientes' ? f.activo && (f.nivel === 'falta' || f.nivel === 'atencion') : f.activo && f.nivel === 'falta'))
  const alternar = (id: string) => setAbiertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const titulos = filas[0]?.chequeos.map((c) => c.titulo) ?? []

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {(['falta', 'atencion', 'ok'] as const).map((n) => {
          const { txt, cls, fondo, Icono } = NIVEL[n]
          return <span key={n} className={`badge gap-1.5 ${fondo} ${cls}`}><Icono size={13} />{conteo(n)} {txt.toLowerCase()}</span>
        })}
        <div className="ml-auto flex flex-wrap gap-1.5" role="group" aria-label="Filtrar negocios">
          {FILTROS.map((f) => <button key={f.v} type="button" onClick={() => setFiltro(f.v)} aria-pressed={filtro === f.v} className={'btn btn-sm ' + (filtro === f.v ? 'btn-primary' : '')}>{f.t}</button>)}
        </div>
      </div>

      {/* celular: una tarjeta por negocio (la matriz no entra a lo ancho) */}
      <div className="space-y-2 md:hidden">
        {visibles.length === 0 && <p className="card p-6 text-center text-sm text-rs-muted">Ningún negocio coincide con el filtro.</p>}
        {visibles.map((f) => {
          const abierto = abiertos.has(f.id)
          return (
            <div key={f.id} className={'card p-3 ' + (f.activo ? '' : 'opacity-50')}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{f.nombre}{!f.activo && <span className="badge ml-2 bg-rs-danger/15 text-rs-danger">Inactivo</span>}</div>
                  <div className="font-mono text-xs text-rs-muted">{f.slug}{f.sedes > 0 && ` · ${f.sedes} sede${f.sedes === 1 ? '' : 's'}`}</div>
                </div>
                <button type="button" onClick={() => alternar(f.id)} aria-expanded={abierto} aria-label={`Detalle de ${f.nombre}`} className="btn btn-sm px-2"><ChevronDown size={14} className={'transition-transform ' + (abierto ? 'rotate-180' : '')} /></button>
              </div>
              <div className="mt-2 grid grid-cols-5 gap-1">
                {f.chequeos.map((c) => <div key={c.clave} className="flex flex-col items-center gap-1 text-center text-[10px] leading-tight text-rs-muted"><Punto nivel={c.nivel} titulo={c.titulo} /><span>{c.titulo}</span></div>)}
              </div>
              {abierto && <div className="mt-3 border-t border-rs-border pt-3"><Detalle f={f} /></div>}
            </div>
          )
        })}
      </div>

      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full min-w-[720px]">
          <thead className="border-b border-rs-border">
            <tr>
              <th className="th">Negocio</th>
              {titulos.map((t) => <th key={t} className="th text-center">{t}</th>)}
              <th className="th w-10"><span className="sr-only">Detalle</span></th>
            </tr>
          </thead>
          <tbody>
            {visibles.length === 0 && <tr><td colSpan={titulos.length + 2} className="td py-8 text-center text-rs-muted">Ningún negocio coincide con el filtro.</td></tr>}
            {visibles.map((f) => {
              const abierto = abiertos.has(f.id)
              return (
                <Fragment key={f.id}>
                  <tr className={'border-b border-rs-border/60 hover:bg-rs-raised/40 ' + (f.activo ? '' : 'opacity-50')}>
                    <td className="td">
                      <div className="font-medium">{f.nombre}{!f.activo && <span className="badge ml-2 bg-rs-danger/15 text-rs-danger">Inactivo</span>}</div>
                      <div className="font-mono text-xs text-rs-muted">{f.slug}{f.sedes > 0 && ` · ${f.sedes} sede${f.sedes === 1 ? '' : 's'}`}</div>
                    </td>
                    {f.chequeos.map((c) => <td key={c.clave} className="td text-center"><Punto nivel={c.nivel} titulo={c.titulo} /></td>)}
                    <td className="td">
                      <button type="button" onClick={() => alternar(f.id)} aria-expanded={abierto} aria-label={`Detalle de ${f.nombre}`} className="btn btn-sm px-2"><ChevronDown size={14} className={'transition-transform ' + (abierto ? 'rotate-180' : '')} /></button>
                    </td>
                  </tr>
                  {abierto && (
                    <tr className="border-b border-rs-border/60 bg-rs-raised/30">
                      <td colSpan={titulos.length + 2} className="px-4 py-3"><Detalle f={f} /></td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-rs-muted">Solo lee lo que hay guardado y la actividad de los últimos 30 días: no manda mensajes ni llama a BotConversa ni a n8n. Un “revisar” no es un error: es algo que conviene mirar.</p>
    </div>
  )
}
