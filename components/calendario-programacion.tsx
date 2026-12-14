'use client'

import { textoFranja, turnosSinHora } from '@/lib/turnos-web'
import { useMemo, useState, useTransition } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Clapperboard, Lock, Sparkles, Trash2 } from 'lucide-react'
import { aplicarCambios, cargarCalendario, cerrarRango, quitarProgramacion, reabrirBloqueo, type DatosCalendario, type DiaProg, type OpTurno, type ShowProg, type TurnoDia } from '@/app/(panel)/programacion-actions'
import { useConfirm, useToast } from '@/components/feedback'
import { FechaInput } from '@/components/inputs'
import Modal from '@/components/modal'
import { Spinner } from '@/components/ui'
import { DIAS_SEMANA } from '@/lib/dias'
import { fechaCorta, fechaLarga, sumarDias } from '@/lib/fechas'
import type { TurnoWeb } from '@/lib/turnos-web'

interface Props {
  hoy: string; desde: string; hasta: string; negocio: string
  sedeInicial: string | null; sedes: { id: string; nombre: string }[]
  tipos: { clave: string; etiqueta: string }[]
  inicial: DatosCalendario | null; errorInicial: string | null
}

const finDeMes = (d: string) => sumarDias(sumarDias(d.slice(0, 8) + '01', 32).slice(0, 8) + '01', -1)
const mesDe = (d: string, delta: number) => { const p = sumarDias(d.slice(0, 8) + '01', delta > 0 ? 32 : -1).slice(0, 8) + '01'; return p }
const nombreMes = (d: string) => new Date(d.slice(0, 8) + '01T12:00:00Z').toLocaleDateString('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const diaCorto = (f: string) => DIAS_SEMANA.find((x) => x.n === new Date(f + 'T12:00:00Z').getUTCDay())?.c ?? ''
const periodoTxt = (t: Pick<TurnoWeb, 'desde' | 'hasta'>) => (t.desde && t.hasta ? `del ${fechaCorta(t.desde)} al ${fechaCorta(t.hasta)}` : t.desde ? `desde el ${fechaCorta(t.desde)}` : t.hasta ? `hasta el ${fechaCorta(t.hasta)}` : '')

export default function CalendarioProgramacion({ hoy, desde: d0, hasta: h0, negocio, sedeInicial, sedes, tipos, inicial, errorInicial }: Props) {
  const toast = useToast()
  const confirmar = useConfirm()
  const [pend, start] = useTransition()
  const [desde, setDesde] = useState(d0), [hasta, setHasta] = useState(h0)
  const [sede, setSede] = useState<string | null>(sedeInicial)
  const [datos, setDatos] = useState<DatosCalendario | null>(inicial)
  const [error, setError] = useState<string | null>(errorInicial)
  const [sel, setSel] = useState<{ a: string; b: string | null } | null>(null)
  const [modal, setModal] = useState(false)
  const etiqueta = useMemo(() => new Map(tipos.map((t) => [t.clave, t.etiqueta])), [tipos])

  const cargar = (d: string, h: string, s: string | null) => {
    setDesde(d); setHasta(h); setSede(s); setSel(null)
    start(async () => { const r = await cargarCalendario(d, h, s); if (r.ok) { setDatos(r); setError(null) } else setError(r.error) })
  }
  const recargar = () => cargar(desde, hasta, sede)
  const ejecutar = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) =>
    start(async () => { const r = await fn(); if (!r.ok) { toast({ tipo: 'error', texto: r.error ?? 'Ocurrió un error' }); return } toast({ texto: ok }); const c = await cargarCalendario(desde, hasta, sede); if (c.ok) { setDatos(c); setError(null) } })

  // columnas: los turnos que aparecen en el rango, en el orden en que aparecen
  // ordenadas por horario (el almuerzo antes que la cena), no por el día en que aparece cada una
  const columnas = useMemo(() => {
    const primera = new Map<string, string>()
    for (const d of datos?.dias ?? []) for (const t of d.turnos) { const h = [...t.horas].sort()[0] ?? '99:99'; if (!primera.has(t.nombre) || h < primera.get(t.nombre)!) primera.set(t.nombre, h) }
    return [...primera.entries()].sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0])).map(([n]) => n)
  }, [datos])
  const showsPorDia = useMemo(() => { const m = new Map<string, ShowProg[]>(); for (const s of datos?.shows ?? []) m.set(s.fecha, [...(m.get(s.fecha) ?? []), s]); return m }, [datos])
  const conShows = !!datos?.conShows
  const rango = sel ? (sel.b ? (sel.a <= sel.b ? [sel.a, sel.b] : [sel.b, sel.a]) : [sel.a, sel.a]) : null
  const enRango = (f: string) => !!rango && f >= rango[0] && f <= rango[1]
  const tocar = (f: string) => setSel((s) => (!s || s.b ? { a: f, b: null } : { a: s.a, b: f }))
  const especiales = (datos?.turnos ?? []).filter((t) => t.desde || t.hasta)
  const sinEdicion = datos?.origen === 'negocio' && !!sede
  const porTurno = turnosSinHora(datos?.turnos ?? [])
  const rangoTxt = rango ? (rango[0] === rango[1] ? fechaLarga(rango[0]) : `${fechaLarga(rango[0])} al ${fechaLarga(rango[1])}`) : ''

  const cerrarTodo = async () => {
    if (!rango) return
    if (!(await confirmar({ titulo: 'Cerrar todo el día', texto: `No se van a poder hacer reservas nuevas ${rango[0] === rango[1] ? 'ese día' : 'en esos días'} (${rangoTxt}). Las reservas que ya existen siguen en pie.`, confirmar: 'Cerrar', peligro: true }))) return
    ejecutar(() => cerrarRango({ desde: rango[0], hasta: rango[1], sede, todoElDia: true, horas: [], motivo: '' }), 'Días cerrados')
  }
  const quitar = async (t: TurnoWeb) => {
    if (!(await confirmar({ titulo: `Quitar la programación de ${t.nombre}`, texto: `Vuelve el turno convencional ${periodoTxt(t)}.`, confirmar: 'Quitar', peligro: true }))) return
    ejecutar(() => quitarProgramacion({ sede, nombre: t.nombre, desde: t.desde ?? null, hasta: t.hasta ?? null }), 'Programación quitada')
  }

  return (
    <div className="space-y-5">
      <div className="animate-fade-up">
        <h1 className="flex items-center gap-2 text-xl font-bold sm:text-2xl"><CalendarDays className="text-rs-lime" size={22} />Calendario de programación</h1>
        <p className="text-sm text-rs-muted">Mirá, día por día y turno por turno, qué ofrece el sitio de reservas de {negocio}. Elegí un rango de días para programar un cambio por un tiempo o cerrar.</p>
      </div>

      <div className="card flex flex-wrap items-end gap-3 p-3">
        <div className="flex items-center gap-1">
          <button type="button" className="btn btn-sm w-8 px-0" aria-label="Mes anterior" disabled={pend} onClick={() => { const m = mesDe(desde, -1); cargar(m, finDeMes(m), sede) }}><ChevronLeft size={14} /></button>
          <span className="min-w-36 text-center text-sm font-semibold capitalize">{nombreMes(desde)}</span>
          <button type="button" className="btn btn-sm w-8 px-0" aria-label="Mes siguiente" disabled={pend} onClick={() => { const m = mesDe(desde, 1); cargar(m, finDeMes(m), sede) }}><ChevronRight size={14} /></button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-rs-muted">Rango</span>
          <FechaInput id="prog_desde" value={desde} onChange={(v) => { if (v) cargar(v, hasta >= v && hasta <= sumarDias(v, 61) ? hasta : sumarDias(v, 30), sede) }} className="w-40" />
          <span className="text-xs text-rs-muted">al</span>
          <FechaInput id="prog_hasta" value={hasta} min={desde} max={sumarDias(desde, 61)} onChange={(v) => { if (v) cargar(desde, v, sede) }} className="w-40" />
        </div>
        {sedes.length > 1 && (
          <div><label className="label" htmlFor="prog_sede">Sede</label>
            <select id="prog_sede" value={sede ?? ''} onChange={(e) => cargar(desde, hasta, e.target.value || null)} className="input h-9 py-0 text-sm"><option value="">Todo el negocio</option>{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></div>
        )}
        {pend && <Spinner />}
      </div>

      {sinEdicion && <p className="rounded-md border border-rs-warn/40 bg-rs-warn/10 px-3 py-2 text-xs text-rs-warn">Esta sede usa los turnos del negocio: un cambio de programación vale para todas las sedes.</p>}
      {error && <p role="alert" className="text-sm text-rs-danger">{error}</p>}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-rs-muted" aria-label="Referencias">
        <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-sm border border-rs-border bg-rs-raised/40" />Programación de siempre</span>
        <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-sm border border-rs-lime/60 bg-rs-lime/10" /><Sparkles size={11} />Programación especial</span>
        <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-sm border border-rs-danger/50 bg-rs-danger/10" /><Lock size={11} />Bloqueado</span>
        <span>Tocá un día para elegirlo; tocá otro para elegir el rango entre los dos.</span>
      </div>

      {datos && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full min-w-[560px] border-collapse text-left text-sm" data-calendario-programacion>
            <thead>
              <tr className="border-b border-rs-border text-xs uppercase tracking-wide text-rs-muted">
                <th className="px-3 py-2 font-medium">Día</th>
                {columnas.map((c) => <th key={c} className="px-3 py-2 font-medium">{c}</th>)}
                {columnas.length === 0 && <th className="px-3 py-2 font-medium">Turnos</th>}
                {conShows && <th className="px-3 py-2 font-medium"><span className="inline-flex items-center gap-1"><Clapperboard size={12} />Shows</span></th>}
              </tr>
            </thead>
            <tbody>
              {datos.dias.map((d) => <Fila key={d.fecha} dia={d} columnas={columnas} shows={conShows ? showsPorDia.get(d.fecha) ?? [] : null} sinHoras={!!porTurno} hoy={hoy} seleccionado={enRango(d.fecha)} onTocar={() => tocar(d.fecha)} etiqueta={etiqueta} />)}
            </tbody>
          </table>
        </div>
      )}

      {rango && (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-rs-lime/50 bg-rs-card p-3 shadow-lg" data-barra-seleccion>
          <p className="min-w-0 flex-1 text-sm"><b>{rangoTxt}</b>{!sel?.b && <span className="text-rs-muted"> · tocá otro día para completar el rango</span>}</p>
          <button type="button" className="btn btn-primary btn-sm" disabled={pend} onClick={() => setModal(true)}>Cambiar lo que se ofrece…</button>
          <button type="button" className="btn btn-sm btn-danger" disabled={pend} onClick={cerrarTodo}><Lock size={13} />Cerrar todo el día</button>
          <button type="button" className="btn btn-sm" onClick={() => setSel(null)}>Cancelar</button>
        </div>
      )}

      <section className="card space-y-2 p-4" data-programaciones-especiales>
        <h2 className="text-sm font-semibold">Programaciones especiales</h2>
        {especiales.length === 0 ? <p className="text-sm text-rs-muted">No hay ninguna. Elegí un rango de días y tocá “Cambiar lo que se ofrece…”.</p> : (
          <ul className="space-y-1.5">
            {especiales.map((t, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 rounded-md border border-rs-lime/30 bg-rs-lime/5 px-3 py-2 text-sm">
                <Sparkles size={13} className="text-rs-lime" />
                <span className="font-semibold">{t.nombre}</span><span className="text-rs-muted">{periodoTxt(t)}</span>
                <span className="text-xs text-rs-muted">{t.dias ? `solo ${t.dias.map((x) => DIAS_SEMANA.find((d) => d.n === x)?.c).join(' ')}` : 'todos los días'}{t.tipos ? ` · ${t.tipos.map((x) => etiqueta.get(x) ?? x).join(', ')}` : ' · todos los tipos'}</span>
                <button type="button" className="btn btn-sm btn-danger ml-auto" disabled={pend} onClick={() => quitar(t)}><Trash2 size={13} />Quitar</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card space-y-2 p-4" data-bloqueos-rango>
        <h2 className="text-sm font-semibold">Bloqueos en este rango</h2>
        {(datos?.bloqueos ?? []).length === 0 ? <p className="text-sm text-rs-muted">No hay días ni turnos cerrados en estas fechas.</p> : (
          <ul className="space-y-1.5">
            {(datos?.bloqueos ?? []).map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-2 rounded-md border border-rs-danger/30 bg-rs-danger/5 px-3 py-2 text-sm">
                <Lock size={13} className="text-rs-danger" />
                <span className="font-semibold">{b.sin_fin ? `Desde el ${fechaCorta(b.fecha)}, sin fin` : b.fecha_hasta ? `${fechaCorta(b.fecha)} al ${fechaCorta(b.fecha_hasta)}` : fechaCorta(b.fecha)}</span>
                <span className="text-xs text-rs-muted">{b.hora_desde && b.hora_hasta ? (porTurno ? textoFranja(porTurno, b.hora_desde, b.hora_hasta) : `${b.hora_desde} a ${b.hora_hasta} hs`) : 'todo el día'}{b.motivo ? ` · ${b.motivo}` : ''}</span>
                <button type="button" className="btn btn-sm ml-auto" disabled={pend} onClick={() => ejecutar(() => reabrirBloqueo(b.id), 'Reabierto')}>Reabrir</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {modal && rango && datos && (
        <ModalProgramar desde={rango[0]} hasta={rango[1]} sede={sede} dias={datos.dias.filter((d) => d.fecha >= rango[0] && d.fecha <= rango[1])} columnas={columnas} turnos={datos.turnos} tipos={tipos} onClose={() => setModal(false)} onListo={() => { setModal(false); setSel(null); recargar() }} />
      )}
    </div>
  )
}

function Fila({ dia, columnas, shows, hoy, seleccionado, onTocar, etiqueta, sinHoras }: { sinHoras: boolean; dia: DiaProg; columnas: string[]; shows: ShowProg[] | null; hoy: string; seleccionado: boolean; onTocar: () => void; etiqueta: Map<string, string> }) {
  const pasado = dia.fecha < hoy
  return (
    <tr onClick={onTocar} data-dia={dia.fecha} aria-selected={seleccionado} className={'cursor-pointer border-b border-rs-border/60 align-top transition ' + (seleccionado ? 'bg-rs-lime/10 ' : 'hover:bg-rs-raised/40 ') + (pasado ? 'opacity-50' : '')}>
      <td className="whitespace-nowrap px-3 py-2"><span className="font-semibold capitalize">{diaCorto(dia.fecha)}</span> <span className="tabular-nums text-rs-muted">{fechaCorta(dia.fecha)}</span>{dia.fecha === hoy && <span className="badge ml-1.5 bg-rs-lime/15 text-rs-lime">Hoy</span>}</td>
      {!dia.abierto || dia.turnos.length === 0
        ? <td colSpan={Math.max(columnas.length, 1)} className="px-3 py-2 text-xs text-rs-muted">{!dia.abierto ? 'Cerrado (el local no abre ese día)' : 'Sin turnos ese día'}</td>
        : columnas.map((c) => { const t = dia.turnos.find((x) => x.nombre === c); return <td key={c} className="px-2 py-1.5">{t ? <Celda t={t} etiqueta={etiqueta} /> : <span className="px-1 text-xs text-rs-muted">—</span>}</td> })}
      {shows && (
        <td className="px-2 py-1.5" data-shows-dia={dia.fecha}>
          {shows.length === 0 ? <span className="px-1 text-xs text-rs-muted">—</span> : (
            <ul className="space-y-1">
              {shows.map((s) => (
                <li key={s.id} className={'rounded-md border border-rs-lime/40 bg-rs-lime/5 px-2 py-1 text-xs ' + (s.visible ? '' : 'opacity-60')} data-show-cal={s.titulo}>
                  <span className="font-semibold">{s.titulo}</span>
                  <span className="text-rs-muted"> · {s.turnos.length ? s.turnos.join(' y ') : 'todo el día'}{s.hora && !sinHoras ? ` · ${s.hora} hs` : ''}{s.visible ? '' : ' · oculto'}</span>
                </li>
              ))}
            </ul>
          )}
        </td>
      )}
    </tr>
  )
}

function Celda({ t, etiqueta }: { t: TurnoDia; etiqueta: Map<string, string> }) {
  const clase = t.bloqueado ? 'border-rs-danger/50 bg-rs-danger/10' : t.especial ? 'border-rs-lime/60 bg-rs-lime/10' : 'border-rs-border bg-rs-raised/40'
  return (
    <div className={'rounded-md border px-2 py-1 text-xs ' + clase} data-turno-dia={t.nombre}>
      <div className="flex items-center gap-1 font-semibold">
        {t.bloqueado && <Lock size={11} className="text-rs-danger" />}{t.especial && !t.bloqueado && <Sparkles size={11} className="text-rs-lime" />}
        <span>{t.bloqueado ? 'Bloqueado' : t.sin_hora ? 'Abierto' : t.horas.join(' · ')}</span>
      </div>
      {t.tipos.length > 0 ? <p className="mt-0.5 leading-snug text-rs-muted">{t.tipos.map((x) => etiqueta.get(x) ?? x).join(', ')}</p> : <p className="mt-0.5 text-rs-warn">Sin tipos para elegir</p>}
      {t.reservas > 0 && <p className="mt-0.5 text-rs-text">{t.reservas} reserva{t.reservas === 1 ? '' : 's'} · {t.personas} pers.</p>}
    </div>
  )
}

type Marca = 'on' | 'off' | 'mixto' | 'extra' | 'imposible'
interface EstadoTurno { cerrar: boolean; reabrir: boolean; ofrecer: boolean; presente: number; abiertos: number; bloqueados: number; tipos: Record<string, Marca> }

/**
 * Cómo está hoy cada tipo en un turno, mirando los días elegidos:
 * tildado si se ofrece todos esos días, a medias si solo algunos, sin tildar si ninguno; “extra” si el tipo no rige esos días por su propia regla pero se puede habilitar
 * para esas fechas; “imposible” si el tipo está limitado a otros turnos.
 */
function estadoInicial(nombre: string, dias: DiaProg[], tipos: { clave: string }[]): EstadoTurno {
  const todos = dias.flatMap((d) => d.turnos.filter((t) => t.nombre === nombre))
  const abiertos = dias.filter((d) => d.abierto).flatMap((d) => d.turnos.filter((t) => t.nombre === nombre))
  const marca = (clave: string): Marca => {
    const posibles = todos.filter((t) => t.posibles.includes(clave))
    if (posibles.length === 0) return todos.some((t) => t.habilitables.includes(clave)) ? 'extra' : 'imposible'
    const ofrecidos = posibles.filter((t) => t.tipos.includes(clave)).length
    return ofrecidos === posibles.length ? 'on' : ofrecidos === 0 ? 'off' : 'mixto'
  }
  return { cerrar: false, reabrir: false, ofrecer: false, presente: todos.length, abiertos: abiertos.length, bloqueados: abiertos.filter((t) => t.bloqueado).length, tipos: Object.fromEntries(tipos.map((t) => [t.clave, marca(t.clave)])) }
}

function ModalProgramar({ desde, hasta, sede, dias, columnas, turnos, tipos, onClose, onListo }: { desde: string; hasta: string; sede: string | null; dias: DiaProg[]; columnas: string[]; turnos: TurnoWeb[]; tipos: { clave: string; etiqueta: string }[]; onClose: () => void; onListo: () => void }) {
  const toast = useToast()
  const [pend, start] = useTransition()
  // los turnos del calendario y los que están armados pero no rigen en estos días (para poder ofrecerlos)
  const nombres = useMemo(() => {
    const extra = turnos.filter((t) => !columnas.some((c) => c.toLowerCase() === t.nombre.toLowerCase())).sort((a, b) => ([...a.horas].sort()[0] ?? '').localeCompare([...b.horas].sort()[0] ?? '')).map((t) => t.nombre)
    return [...columnas, ...extra.filter((n, i) => extra.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i)]
  }, [columnas, turnos])
  const inicial = useMemo(() => Object.fromEntries(nombres.map((n) => [n, estadoInicial(n, dias, tipos)])), [nombres, dias, tipos])
  const [est, setEst] = useState<Record<string, EstadoTurno>>(inicial)
  const [abrirDias, setAbrirDias] = useState(false)
  const cerrados = dias.filter((d) => !d.abierto).length
  const poner = (n: string, c: Partial<EstadoTurno>) => setEst((x) => ({ ...x, [n]: { ...x[n], ...c } }))
  const tocarTipo = (n: string, clave: string) => setEst((x) => ({ ...x, [n]: { ...x[n], tipos: { ...x[n].tipos, [clave]: x[n].tipos[clave] === 'on' ? 'off' : 'on' } } }))
  const cambiosDe = (n: string) => ({
    activar: tipos.filter((t) => inicial[n].tipos[t.clave] !== 'on' && inicial[n].tipos[t.clave] !== 'imposible' && est[n].tipos[t.clave] === 'on').map((t) => t.clave),
    quitar: tipos.filter((t) => inicial[n].tipos[t.clave] !== 'off' && inicial[n].tipos[t.clave] !== 'extra' && inicial[n].tipos[t.clave] !== 'imposible' && est[n].tipos[t.clave] === 'off').map((t) => t.clave),
  })
  const hayOp = (n: string) => { const c = cambiosDe(n); return c.activar.length + c.quitar.length > 0 || est[n].cerrar || est[n].reabrir || est[n].ofrecer }
  const hayCambios = abrirDias || nombres.some(hayOp)
  const todosCerrados = columnas.length > 0 && columnas.every((n) => est[n].cerrar)

  const aplicar = () => start(async () => {
    const ops: OpTurno[] = nombres.filter(hayOp).map((n) => ({ nombre: n, ...cambiosDe(n), ofrecer: est[n].ofrecer, reabrir: est[n].reabrir, cerrar: est[n].cerrar }))
    const r = await aplicarCambios({ desde, hasta, sede, abrirDias, cerrarTodoElDia: todosCerrados, turnos: ops })
    if (!r.ok) { toast({ tipo: 'error', texto: r.error ?? 'No se pudo guardar' }); return }
    toast({ texto: r.nota ? `Guardado. ${r.nota}` : 'Programación guardada' })
    onListo()
  })

  return (
    <Modal titulo="Qué se ofrece en estos días" onClose={onClose} ancho="max-w-2xl">
      <div className="space-y-4">
        <p className="text-sm">Del <b>{fechaLarga(desde)}</b>{desde !== hasta && <> al <b>{fechaLarga(hasta)}</b></>}. Lo que ya está activo aparece tildado: agregá o sacá lo que quieras, abrí lo que está cerrado o cerrá lo que está abierto. Pasadas esas fechas, los tipos y turnos vuelven a la programación de siempre.</p>
        {cerrados > 0 && (
          <label className="flex items-start gap-2 rounded-md border border-rs-border/60 bg-rs-raised/30 px-3 py-2 text-sm" data-abrir-dias>
            <input type="checkbox" checked={abrirDias} onChange={(e) => setAbrirDias(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#c8e62b]" />
            <span>Abrir {cerrados === dias.length ? 'estos días' : cerrados === 1 ? 'el día en que el local no abre' : `los ${cerrados} días en que el local no abre`}<span className="block text-xs text-rs-muted">Son días fuera de los días de apertura habituales: se agregan como días extra y se ofrece lo que el turno tenga ese día de la semana.</span></span>
          </label>
        )}
        {nombres.length === 0 && <p className="text-sm text-rs-muted">No hay turnos armados. Cargalos en Configuración → Reservas web.</p>}
        {nombres.map((n) => {
          const e = est[n], ini = inicial[n]
          if (ini.presente === 0) return (
            <fieldset key={n} className="space-y-2 rounded-md border border-rs-border/60 bg-rs-raised/20 p-3" data-modal-turno={n}>
              <legend className="px-1 text-sm font-semibold">{n}</legend>
              <p className="text-xs text-rs-muted">Este turno no rige en los días elegidos.</p>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={e.ofrecer} onChange={(ev) => poner(n, { ofrecer: ev.target.checked })} className="h-4 w-4 accent-[#c8e62b]" />Ofrecer este turno en estas fechas</label>
              {e.ofrecer && <p className="text-xs text-rs-muted">Se ofrece con los mismos horarios y tipos que tiene los demás días. Después podés ajustar los tipos volviendo a abrir esta ventana.</p>}
            </fieldset>
          )
          const bloqueado = ini.bloqueados > 0
          return (
            <fieldset key={n} className={'space-y-2 rounded-md border p-3 ' + (e.cerrar ? 'border-rs-danger/50 bg-rs-danger/5' : 'border-rs-border/60 bg-rs-raised/20')} data-modal-turno={n}>
              <legend className="px-1 text-sm font-semibold">{n} <span className="text-xs font-normal text-rs-muted">· {ini.presente} día{ini.presente === 1 ? '' : 's'}</span></legend>
              <div>
                <p className="label">Tipos de reserva que se ofrecen</p>
                <div className="flex flex-wrap gap-1.5">
                  {tipos.map((x) => {
                    const m = e.tipos[x.clave], ini0 = ini.tipos[x.clave]
                    const apagado = m === 'imposible' || e.cerrar
                    const clase = m === 'on' ? 'border-rs-lime/70 bg-rs-lime/15 font-semibold text-rs-lime' : m === 'mixto' ? 'border-dashed border-rs-lime/70 bg-rs-lime/5 text-rs-lime' : m === 'imposible' ? 'cursor-not-allowed border-rs-border/50 text-rs-muted line-through opacity-50' : ini0 === 'extra' ? 'border-dashed border-rs-control text-rs-muted hover:border-rs-lime/40' : 'border-rs-control text-rs-muted hover:border-rs-lime/40'
                    return (
                      <label key={x.clave} title={m === 'imposible' ? 'Ese tipo está limitado a otros turnos (Configuración → Tipos de reserva)' : ini0 === 'extra' ? 'Ese tipo no se ofrece esos días por su propia regla: si lo tildás, se habilita para estas fechas' : m === 'mixto' ? 'Se ofrece solo algunos de estos días: tocalo para ofrecerlo todos' : undefined}
                        className={'inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition ' + (apagado ? '' : 'cursor-pointer ') + clase}>
                        <input type="checkbox" className="sr-only" aria-label={`${x.etiqueta} (${n})`} disabled={apagado} checked={m === 'on' || m === 'mixto'} onChange={() => tocarTipo(n, x.clave)} />{ini0 === 'extra' && m !== 'on' ? '+ ' : ''}{x.etiqueta}{m === 'mixto' ? ' ·' : ''}
                      </label>
                    )
                  })}
                </div>
                <p className="mt-1 text-xs text-rs-muted">Línea punteada: se ofrece solo algunos de los días elegidos. Con «+»: no se ofrece esos días por la regla del propio tipo, pero lo podés habilitar para estas fechas. Tachado: el tipo está limitado a otros turnos.</p>
              </div>
              {bloqueado && (
                <label className="flex items-center gap-2 text-sm text-rs-lime" data-reabrir>
                  <input type="checkbox" checked={e.reabrir} disabled={e.cerrar} onChange={(ev) => poner(n, { reabrir: ev.target.checked })} className="h-4 w-4 accent-[#c8e62b]" />
                  Reabrir este turno <span className="text-xs text-rs-muted">(está bloqueado {ini.bloqueados === ini.abiertos ? 'en todos esos días' : `en ${ini.bloqueados} de ${ini.abiertos} días`})</span>
                </label>
              )}
              {ini.bloqueados < ini.abiertos && (
                <label className="flex items-center gap-2 text-sm text-rs-danger">
                  <input type="checkbox" checked={e.cerrar} onChange={(ev) => poner(n, { cerrar: ev.target.checked, reabrir: ev.target.checked ? false : e.reabrir })} className="h-4 w-4" />
                  No se ofrece este turno en estas fechas (cerrar)
                </label>
              )}
            </fieldset>
          )
        })}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-primary" disabled={pend || !hayCambios} onClick={aplicar}>{pend && <Spinner />}{pend ? 'Guardando…' : 'Aplicar'}</button>
        </div>
      </div>
    </Modal>
  )
}
