'use client'

import { CHIP_DIA } from '@/lib/chips'
import { useEffect, useRef, useState, useTransition } from 'react'
import { ArrowDown, ArrowUp, Clock, MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { useConfirm, useResultado, useToast } from '@/components/feedback'
import { FechaInput, HoraInput, TelefonoInput } from '@/components/inputs'
import SelectorFranja from '@/components/selector-franja'
import { textoFranja, type TurnoElegible } from '@/lib/turnos-web'
import Modal from '@/components/modal'
import { useAccionFormulario } from '@/components/use-accion-formulario'
import { Spinner } from '@/components/ui'
import { EstadoGuardado, estadoDeFormulario } from '@/components/estado-guardado'
import { guardarTicketReservas } from '../actions'
import type { TicketReservas } from '@/lib/ticket'
import { agregarFechaBloqueada, alternarSede, borrarFechaBloqueada, borrarRegla, borrarUbicacion, eliminarSede, guardarAforo, guardarFuncionesNegocio, guardarRegla, guardarSede, guardarUbicacion, moverUbicacion, guardarWebhookCliente, guardarWebhookPedidos, guardarWebhookSede, probarWebhookCliente, probarWebhookPedidos, quitarWebhookSede, type ActionResult } from '../actions'
import { guardarModulos } from '../modulos-actions'
import { guardarSesionesWaha } from '../conexion-actions'
import ModulosPicker from '@/components/modulos-picker'
import type { ModulosActivos } from '@/lib/modulos'
import { guardarPausaAuto } from '../pausados-actions'
import { UNIDADES_PAUSA, partirMinutos, type PausaAuto } from '@/lib/pausas'
import { DIAS_SEMANA, textoDias } from '@/lib/dias'
import { fechaCorta } from '@/lib/fechas'
import { ESTADOS_AVISO_PEDIDO, labelEstadoPedido } from '@/lib/pedidos'

function Guardar({ pending, children = 'Guardar' }: { pending: boolean; children?: React.ReactNode }) {
  return <button disabled={pending} className="btn btn-primary">{pending && <Spinner />}{pending ? 'Guardando…' : children}</button>
}

// ---------------------------------------------------------------------------
// Aforo total por día
// ---------------------------------------------------------------------------
export function AforoForm({ aforo, puedeEditar, sedeId }: { aforo: number | null; puedeEditar: boolean; sedeId?: string }) {
  const f = useAccionFormulario(guardarAforo, { auto: puedeEditar })
  const { state, formProps } = f
  return (
    <form {...formProps} className="mt-3 flex flex-wrap items-center gap-3">
      {sedeId && <input type="hidden" name="sucursal_id" value={sedeId} />}
      <input name="aforo" type="number" min={1} defaultValue={aforo ?? ''} placeholder="Sin límite" disabled={!puedeEditar} aria-label="Aforo máximo" className="input w-32" />
      <span className="text-sm text-rs-muted">personas por día</span>
      {puedeEditar && <EstadoGuardado estado={estadoDeFormulario(f)} />}
      {state && !state.ok && <p role="alert" className="basis-full text-sm text-rs-danger">{state.error}</p>}
    </form>
  )
}

// ---------------------------------------------------------------------------
// Ticket promedio de las reservas (estimado)
// ---------------------------------------------------------------------------
export function TicketReservasForm({ ticket, puedeEditar }: { ticket: TicketReservas | null; puedeEditar: boolean }) {
  const f = useAccionFormulario(guardarTicketReservas, { auto: puedeEditar })
  const { state, formProps } = f
  return (
    <form {...formProps} className="mt-3 flex flex-wrap items-center gap-3">
      <span className="text-sm text-rs-muted">$</span>
      <input name="valor" type="number" min={1} step="any" defaultValue={ticket?.valor ?? ''} placeholder="Sin cargar" disabled={!puedeEditar} aria-label="Ticket promedio" className="input w-36" />
      <select name="modo" defaultValue={ticket?.modo ?? 'persona'} disabled={!puedeEditar} aria-label="El ticket es por" className="input">
        <option value="persona">por persona</option>
        <option value="reserva">por reserva</option>
      </select>
      {puedeEditar && <EstadoGuardado estado={estadoDeFormulario(f)} />}
      {state && !state.ok && <p role="alert" className="basis-full text-sm text-rs-danger">{state.error}</p>}
    </form>
  )
}

// ---------------------------------------------------------------------------
// Reglas de aforo por franja horaria y ubicación
// ---------------------------------------------------------------------------
export interface ReglaEditable { id: string; sucursal_id: string | null; ubicacion: string | null; hora_desde: string | null; hora_hasta: string | null; maximo: number; dias_semana?: number[] | null; fecha_desde?: string | null; fecha_hasta?: string | null; incluye_hasta?: boolean }

function ReglaForm({ regla, sedes, ubicaciones, puedeTodas, onDone, porTurno }: { porTurno?: TurnoElegible[] | null; regla?: ReglaEditable; sedes: { id: string; nombre: string }[]; ubicaciones: string[]; puedeTodas: boolean; onDone: () => void }) {
  const { state, pending, formProps } = useAccionFormulario(guardarRegla)
  const toast = useToast()
  useEffect(() => { if (state?.ok) { toast({ texto: regla ? 'Regla actualizada' : 'Regla creada' }); onDone() } }, [state]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form {...formProps} className="grid grid-cols-2 gap-3">
      {regla && <input type="hidden" name="id" value={regla.id} />}
      {sedes.length > 0 && (
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor="r_sede">Sede</label>
          <select id="r_sede" name="sucursal_id" defaultValue={regla?.sucursal_id ?? (puedeTodas ? '' : sedes[0].id)} className="input w-full">
            {puedeTodas && <option value="">Todas las sedes</option>}
            {sedes.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select>
        </div>
      )}
      {ubicaciones.length > 0 && (
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor="r_ub">Ubicación</label>
          <select id="r_ub" name="ubicacion" defaultValue={regla?.ubicacion ?? ''} className="input w-full">
            <option value="">Todas las ubicaciones</option>
            {ubicaciones.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </div>
      )}
      {porTurno ? (
        <>
          <div className="col-span-2"><SelectorFranja id="r_turno" porTurno={porTurno} desde={regla?.hora_desde} hasta={regla?.hora_hasta} incluyeHasta={regla?.incluye_hasta === true} /></div>
          <p className="col-span-2 -mt-1 text-xs text-rs-muted">“Todo el día” cuenta todas las reservas. Con un turno elegido, la regla cuenta solo las de ese turno.</p>
        </>
      ) : (
        <>
        <div><label className="label" htmlFor="r_desde">Franja desde</label><HoraInput id="r_desde" name="hora_desde" defaultValue={regla?.hora_desde?.slice(0, 5) ?? ''} /></div>
        <div><label className="label" htmlFor="r_hasta">Franja hasta</label><HoraInput id="r_hasta" name="hora_hasta" defaultValue={regla?.hora_hasta?.slice(0, 5) ?? ''} /></div>
        <label className="col-span-2 flex cursor-pointer items-start gap-3 text-sm">
          <input type="checkbox" name="incluye_hasta" defaultChecked={regla ? regla.incluye_hasta === true : true} className="mt-0.5 h-4 w-4 accent-[#c8e62b]" />
          <span><span className="font-medium">Incluir la hora final en la franja</span><span className="block text-xs text-rs-muted">Con la marca, una franja de 20:00 a 21:30 cubre también las reservas de las 21:30 (las de las 21:31 en adelante quedan fuera). Sin la marca, la franja llega hasta justo antes de la hora final.</span></span>
        </label>
        <p className="col-span-2 -mt-1 text-xs text-rs-muted">Dejá la franja vacía para que valga todo el día. Las reservas fuera de toda franja no cuentan para esta regla ni la respetan.</p>
        </>
      )}
      <fieldset className="col-span-2">
        <legend className="label">Días de la semana</legend>
        <div className="flex flex-wrap gap-2">
          {DIAS_SEMANA.map((d) => (
            <label key={d.n} className={CHIP_DIA}>
              <input type="checkbox" name="dias" value={d.n} defaultChecked={!!regla?.dias_semana?.map(Number).includes(d.n)} className="sr-only" aria-label={d.l} />{d.c}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-rs-muted">Sin marcar ninguno, la regla vale todos los días. Así podés tener un aforo para viernes y sábado y otro para el resto de la semana.</p>
      </fieldset>
      <div><label className="label" htmlFor="r_fdesde">Solo desde (fecha)</label><FechaInput id="r_fdesde" name="fecha_desde" defaultValue={regla?.fecha_desde ?? ''} /></div>
      <div><label className="label" htmlFor="r_fhasta">Hasta (fecha)</label><FechaInput id="r_fhasta" name="fecha_hasta" defaultValue={regla?.fecha_hasta ?? ''} /></div>
      <p className="col-span-2 -mt-1 text-xs text-rs-muted">Opcional: para que la regla valga solo en un rango de fechas (por ejemplo una semana especial). Para un solo día, poné la misma fecha en las dos.</p>
      <div className="col-span-2">
        <label className="label" htmlFor="r_max">Máximo de personas *</label>
        <input id="r_max" name="maximo" type="number" min={1} defaultValue={regla?.maximo ?? ''} className="input w-full" required />
      </div>
      {state && !state.ok && <p role="alert" className="col-span-2 animate-fade-in text-sm text-rs-danger">{state.error}</p>}
      <div className="col-span-2 flex justify-end gap-2">
        <button type="button" onClick={onDone} className="btn">Cancelar</button>
        <Guardar pending={pending}>{regla ? 'Guardar cambios' : 'Crear regla'}</Guardar>
      </div>
    </form>
  )
}

export function ReglasPanel({ reglas, sedes, nombresSede, ubicaciones, puedeTodas, porTurno }: { porTurno?: TurnoElegible[] | null; reglas: ReglaEditable[]; sedes: { id: string; nombre: string }[]; nombresSede: Record<string, string>; ubicaciones: string[]; puedeTodas: boolean }) {
  const [nueva, setNueva] = useState(false)
  const [edit, setEdit] = useState<ReglaEditable | null>(null)
  const [pending, start] = useTransition()
  const confirmar = useConfirm()
  const toast = useToast()
  const texto = (r: ReglaEditable) => [r.sucursal_id ? nombresSede[r.sucursal_id] ?? 'otra sede' : sedes.length > 0 ? 'Todas las sedes' : null, r.ubicacion ?? (ubicaciones.length > 0 ? 'todas las ubicaciones' : null), textoDias(r.dias_semana), r.fecha_desde && r.fecha_hasta ? (r.fecha_desde === r.fecha_hasta ? fechaCorta(r.fecha_desde) : `${fechaCorta(r.fecha_desde)} al ${fechaCorta(r.fecha_hasta)}`) : null, r.hora_desde && r.hora_hasta ? (porTurno ? textoFranja(porTurno, r.hora_desde, r.hora_hasta, r.incluye_hasta === true) : `${r.hora_desde.slice(0, 5)}–${r.hora_hasta.slice(0, 5)}${r.incluye_hasta ? ' (incluida)' : ''}`) : 'todo el día'].filter(Boolean).join(' · ')
  const borrar = async (r: ReglaEditable) => {
    if (!(await confirmar({ titulo: '¿Borrar esta regla de aforo?', texto: texto(r), confirmar: 'Borrar', peligro: true }))) return
    start(async () => { const x = await borrarRegla(r.id); toast(x.ok ? { texto: 'Regla borrada' } : { tipo: 'error', texto: x.error ?? 'No se pudo borrar' }) })
  }
  return (
    <div>
      <ul className="divide-y divide-rs-border/60">
        {reglas.length === 0 && <li className="py-3 text-sm text-rs-muted">Todavía no hay reglas por franja, ubicación o día. Sin reglas, solo rige el total por día.</li>}
        {reglas.map((r, i) => (
          <li key={r.id} className="reveal flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm" style={{ ['--i' as string]: i }}>
            <span className="flex items-center gap-2">
              <Clock size={14} className="text-rs-lime" />
              <span className="font-medium">{texto(r)}</span>
              <span className="badge bg-rs-raised text-rs-lime">máx. {r.maximo}</span>
            </span>
            <span className="flex gap-1.5">
              <button onClick={() => setEdit(r)} className="btn btn-sm"><Pencil size={13} /> Editar</button>
              <button disabled={pending} onClick={() => borrar(r)} aria-label="Borrar regla" className="btn btn-sm btn-danger"><Trash2 size={13} /></button>
            </span>
          </li>
        ))}
      </ul>
      <button onClick={() => setNueva(true)} className="btn btn-sm mt-3"><Plus size={14} /> Nueva regla de aforo</button>
      {nueva && <Modal titulo="Nueva regla de aforo" onClose={() => setNueva(false)}><ReglaForm porTurno={porTurno} sedes={sedes} ubicaciones={ubicaciones} puedeTodas={puedeTodas} onDone={() => setNueva(false)} /></Modal>}
      {edit && <Modal titulo="Editar regla de aforo" onClose={() => setEdit(null)}><ReglaForm porTurno={porTurno} regla={edit} sedes={sedes} ubicaciones={ubicaciones} puedeTodas={puedeTodas} onDone={() => setEdit(null)} /></Modal>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Fechas bloqueadas
// ---------------------------------------------------------------------------
export function BloqueoForm({ sedes = [], puedeTodas = true, ubicaciones = [], porTurno }: { porTurno?: TurnoElegible[] | null; sedes?: { id: string; nombre: string }[]; puedeTodas?: boolean; ubicaciones?: { nombre: string; sucursal_id: string | null }[] }) {
  const { state, pending, formProps } = useAccionFormulario(agregarFechaBloqueada, { reiniciar: true })
  useResultado(state, 'Fecha bloqueada')
  const [sedeId, setSedeId] = useState(puedeTodas ? '' : sedes[0]?.id ?? '')
  const [sinFin, setSinFin] = useState(false)
  const [vuelta, setVuelta] = useState(0)   // para que el selector de turno vuelva a "Todo el día" al limpiar el formulario
  // las ubicaciones que se pueden cerrar: las de la sede elegida (o todas, si el bloqueo es de todas las sedes); "cualquier ubicación" no es una zona real
  const zonas = [...new Set(ubicaciones.filter((u) => !sedeId || !u.sucursal_id || u.sucursal_id === sedeId).map((u) => u.nombre).filter((n) => !n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().startsWith('cualquier')))]
  return (
    <form {...formProps} onReset={() => { setSedeId(puedeTodas ? '' : sedes[0]?.id ?? ''); setSinFin(false); setVuelta((v) => v + 1) }} className="mt-3 flex flex-wrap items-end gap-3">
      {sedes.length > 0 && (
        <div><label className="label" htmlFor="b_sede">Sede</label>
          <select id="b_sede" name="sucursal_id" className="input" value={sedeId} onChange={(e) => setSedeId(e.target.value)}>
            {puedeTodas && <option value="">Todas las sedes</option>}
            {sedes.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select></div>
      )}
      <div><label className="label" htmlFor="b_fecha">Desde el día</label><FechaInput id="b_fecha" name="fecha" required className="w-40" /></div>
      {/* sin fecha final = ese solo día; con "Sin fecha de fin" rige hasta que alguien lo desbloquee */}
      {!sinFin && <div><label className="label" htmlFor="b_fecha_hasta">Hasta el día</label><FechaInput id="b_fecha_hasta" name="fecha_hasta" className="w-40" placeholder="Opcional" /></div>}
      <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="sin_fin" checked={sinFin} onChange={(e) => setSinFin(e.target.checked)} className="h-4 w-4 accent-[#c8e62b]" /><span className="font-medium">Sin fecha de fin</span></label>
      {porTurno ? <SelectorFranja key={vuelta} id="b_turno" porTurno={porTurno} /> : (
        <>
          <div><label className="label" htmlFor="b_desde">Desde la hora</label><HoraInput id="b_desde" name="hora_desde" className="w-28" /></div>
          <div><label className="label" htmlFor="b_hasta">Hasta la hora</label><HoraInput id="b_hasta" name="hora_hasta" className="w-28" /></div>
        </>
      )}
      <div className="min-w-[160px] flex-1"><label className="label" htmlFor="b_motivo">Motivo</label><input id="b_motivo" name="motivo" maxLength={120} placeholder="Opcional" className="input w-full" /></div>
      {zonas.length > 0 && (
        <fieldset className="basis-full">
          <legend className="label">Ubicaciones a cerrar</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {zonas.map((z) => <label key={z} className="flex items-center gap-2 text-sm"><input type="checkbox" name="ubicaciones" value={z} className="h-4 w-4 accent-[#c8e62b]" />{z}</label>)}
          </div>
          <span className="mt-1 block text-xs text-rs-muted">Si no tildás ninguna, se bloquea todo el local. Si tildás algunas, las demás ubicaciones siguen tomando reservas.</span>
        </fieldset>
      )}
      <label className="flex basis-full items-start gap-2 text-sm"><input type="checkbox" name="mostrar_motivo" className="mt-0.5 h-4 w-4 accent-[#c8e62b]" /><span><span className="font-medium">Mostrar este motivo en el sitio de reservas</span><span className="block text-xs text-rs-muted">Lo van a ver tus clientes. Si no lo marcás, el motivo queda solo para el equipo.</span></span></label>
      <p className="basis-full text-xs text-rs-muted">Dejá “Hasta el día” vacío para bloquear un solo día. Con <b>Sin fecha de fin</b> el bloqueo sigue hasta que lo desbloquees con el tacho de la lista (por ejemplo, un sector en refacción). {porTurno ? 'Con “Todo el día” se cierran todos los turnos; si elegís uno, solo ese.' : 'Las horas son opcionales: sin horas se bloquea todo el día.'}</p>
      <Guardar pending={pending}>Bloquear</Guardar>
      {state?.ok && state.nota && <p className="basis-full rounded-rs border border-rs-warn/40 bg-rs-warn/10 px-3 py-2 text-sm" role="status">{state.nota}</p>}
    </form>
  )
}

export function BorrarBloqueo({ id }: { id: string }) {
  const [pending, start] = useTransition()
  const confirmar = useConfirm()
  const toast = useToast()
  return (
    <button
      disabled={pending}
      onClick={async () => {
        if (!(await confirmar({ titulo: '¿Desbloquear?', texto: 'Se borra el bloqueo y vuelve a aceptar reservas en ese período.', confirmar: 'Desbloquear', peligro: true }))) return
        start(async () => { const r = await borrarFechaBloqueada(id); toast(r.ok ? { texto: 'Fecha desbloqueada' } : { tipo: 'error', texto: r.error ?? 'No se pudo desbloquear' }) })
      }}
      aria-label="Desbloquear" title="Desbloquear" className="btn btn-sm btn-danger"
    >
      <Trash2 size={14} />
    </button>
  )
}

// ---------------------------------------------------------------------------
// Funciones del negocio (superadmin)
// ---------------------------------------------------------------------------
export function ModulosForm({ modulos }: { modulos: ModulosActivos }) {
  const { state, pending, formProps } = useAccionFormulario(guardarModulos)
  useResultado(state, 'Módulos guardados')
  return (
    <form {...formProps} className="mt-4 space-y-3 border-t border-rs-border pt-4">
      <h3 className="text-sm font-semibold">Módulos del negocio</h3>
      <p className="text-xs text-rs-muted">Elegí qué módulos tiene este negocio. Lo que apagues desaparece del menú para todos sus usuarios (los datos no se borran).</p>
      <ModulosPicker valores={modulos} />
      <Guardar pending={pending} />
    </form>
  )
}

export interface SedeWebhookUI { id: string; nombre: string; propio: boolean; destino: string; url: string; tieneSecreto: boolean; estados: string[] }

const ESTADOS_UI: { e: string; titulo: string }[] = [
  { e: 'confirmada', titulo: 'Confirmada' },
  { e: 'pendiente_pago', titulo: 'Pendiente de pago (manda el monto a pagar)' },
  { e: 'no_show', titulo: 'No-show' },
  { e: 'cancelada', titulo: 'Cancelada (manda el motivo)' },
]

export function AvisosForm({ config, sedes }: { config: { destino: string; url: string; tieneSecreto: boolean; estados: string[]; disponible: boolean }; sedes: SedeWebhookUI[] }) {
  const { state, pending, formProps } = useAccionFormulario(guardarWebhookCliente)
  useResultado(state, 'Webhook guardado')
  const [destino, setDestino] = useState(config.destino)
  const fila = (e: string, titulo: string) => (
    <label key={e} className="flex cursor-pointer items-center gap-3 text-sm">
      <input type="checkbox" name={'aviso_' + e} defaultChecked={config.estados.includes(e)} className="h-4 w-4 accent-[#c8e62b]" />
      <span className="font-medium">{titulo}</span>
    </label>
  )
  return (
    <div className="mt-4 border-t border-rs-border pt-4">
      <h3 className="text-sm font-semibold">Webhook para avisar al cliente</h3>
      <p className="mt-1 text-xs text-rs-muted">
        {config.disponible ? 'Listo: al cambiar el estado de una reserva se le pregunta a la persona si quiere avisar al cliente.' : 'Sin configurar: el diálogo de cambio de estado no ofrece avisar al cliente.'} Solo se envía cuando la persona elige «y avisar».
      </p>
      <form {...formProps} className="mt-3 space-y-3">
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
          <label className="block text-sm"><span className="mb-1 block text-xs text-rs-muted">Destino</span>
            <select name="destino" value={destino} onChange={(e) => setDestino(e.target.value)} className="input w-full">
              <option value="n8n">n8n</option>
              <option value="botconversa">BotConversa</option>
            </select>
          </label>
          <label className="block text-sm"><span className="mb-1 block text-xs text-rs-muted">URL del webhook</span>
            <input name="url" type="text" inputMode="url" defaultValue={config.url} placeholder="https://…" autoComplete="off" spellCheck={false} className="input w-full" />
          </label>
        </div>
        <label className="block text-sm"><span className="mb-1 block text-xs text-rs-muted">Secreto {destino === 'n8n' ? '(n8n lo valida en el header X-Toque-Secret)' : '(opcional: BotConversa no lo necesita, su URL ya lleva el token)'}</span>
          <input name="secreto" type="password" autoComplete="new-password" placeholder={config.tieneSecreto ? '•••••••• (cargado; dejalo vacío para conservarlo)' : 'Sin secreto'} className="input w-full sm:max-w-md" />
        </label>
        {config.tieneSecreto && (
          <label className="flex cursor-pointer items-center gap-3 text-sm text-rs-muted">
            <input type="checkbox" name="quitar_secreto" className="h-4 w-4 accent-[#c8e62b]" /> Quitar el secreto guardado
          </label>
        )}
        <p className="text-xs text-rs-muted">{destino === 'botconversa'
          ? 'Campos que recibe BotConversa: evento, id_bot, nombre, telefono, estado_reserva, sede, fecha_reserva (DD-MM-AAAA), dia_semana, hora_reserva, cantidad_reserva, tipo_reserva, ubicacion_prefer, observaciones, motivo_cancelacion y sena. El teléfono va solo con dígitos (sin +).'
          : 'Campos que recibe n8n: evento, telefono (solo dígitos, sin +), numero, estado, clienteNombre, cantidadPersonas, fecha, diaSemana, hora, sede, motivoCancelacion y monto.'}</p>
        <div className="space-y-2 pt-1">
          <p className="text-xs text-rs-muted">Estados para los que el flujo del otro lado ya sabe armar el mensaje:</p>
          {fila('confirmada', 'Confirmada')}
          {fila('pendiente_pago', 'Pendiente de pago (manda el monto a pagar)')}
          {fila('no_show', 'No-show')}
          {fila('cancelada', 'Cancelada (manda el motivo)')}
        </div>
        <Guardar pending={pending} />
      </form>
      {config.disponible && <PruebaWebhook />}
      {sedes.length > 0 && (
        <div className="mt-6 border-t border-rs-border pt-4">
          <h3 className="text-sm font-semibold">Por sede</h3>
          <p className="mt-1 text-xs text-rs-muted">Cada sede tiene sus propios estados habilitados. Si no cargás una URL propia, usa la del negocio (varias sedes pueden compartirla). Las sedes sin configuración propia usan los estados del negocio.</p>
          <div className="mt-3 space-y-2">
            {sedes.map((x) => <WebhookSedeForm key={x.id} sede={x} estadosNegocio={config.estados} negocioListo={config.disponible} />)}
          </div>
        </div>
      )}
    </div>
  )
}

const TITULO_ESTADO_PEDIDO: Record<string, string> = {
  nuevo: 'Nuevo (cuando entra un pedido de la carta digital)', aceptado: 'Aceptado (manda la demora estimada)', preparando: 'Preparando', listo: 'Listo', en_camino: 'En camino', entregado: 'Entregado', cancelado: 'Cancelado (manda el motivo)',
}

/** Webhook de pedidos: avisa solo, sin preguntar, cuando entra un pedido de la carta digital y cada vez que cambia de estado. */
export function AvisosPedidosForm({ config }: { config: { destino: string; url: string; tieneSecreto: boolean; estados: string[]; disponible: boolean } }) {
  const { state, pending, formProps } = useAccionFormulario(guardarWebhookPedidos)
  useResultado(state, 'Webhook de pedidos guardado')
  const [destino, setDestino] = useState(config.destino)
  return (
    <div className="mt-4 border-t border-rs-border pt-4" data-webhook-pedidos>
      <h3 className="text-sm font-semibold">Webhook de pedidos</h3>
      <p className="mt-1 text-xs text-rs-muted">
        {config.disponible ? 'Listo: se avisa solo, sin preguntar, cuando entra un pedido de la carta digital y cada vez que un pedido cambia a uno de los estados marcados.' : 'Sin configurar: no se avisa nada cuando cambia un pedido.'} Los pedidos hechos por el chat los contesta el flujo del bot, por eso no se avisan al entrar.
      </p>
      <form {...formProps} className="mt-3 space-y-3">
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
          <label className="block text-sm"><span className="mb-1 block text-xs text-rs-muted">Destino</span>
            <select name="destino" value={destino} onChange={(e) => setDestino(e.target.value)} className="input w-full">
              <option value="n8n">n8n</option>
              <option value="botconversa">BotConversa</option>
            </select>
          </label>
          <label className="block text-sm"><span className="mb-1 block text-xs text-rs-muted">URL del webhook de pedidos</span>
            <input name="url" type="text" inputMode="url" defaultValue={config.url} placeholder="https://…" autoComplete="off" spellCheck={false} className="input w-full" />
          </label>
        </div>
        <label className="block text-sm"><span className="mb-1 block text-xs text-rs-muted">Secreto {destino === 'n8n' ? '(n8n lo valida en el header X-Toque-Secret)' : '(opcional: BotConversa no lo necesita, su URL ya lleva el token)'}</span>
          <input name="secreto" type="password" autoComplete="new-password" placeholder={config.tieneSecreto ? '•••••••• (cargado; dejalo vacío para conservarlo)' : 'Sin secreto'} className="input w-full sm:max-w-md" />
        </label>
        {config.tieneSecreto && (
          <label className="flex cursor-pointer items-center gap-3 text-sm text-rs-muted">
            <input type="checkbox" name="quitar_secreto" className="h-4 w-4 accent-[#c8e62b]" /> Quitar el secreto guardado
          </label>
        )}
        <p className="text-xs text-rs-muted">{destino === 'botconversa'
          ? 'Campos que recibe BotConversa: evento, id_pedido, nombre, telefono (solo dígitos), estado_pedido, tipo_entrega, tipo_pedido, total, subtotal, envio, medio_pago, direccion, mesa, observaciones, motivo_cancelacion, tiempo_estimado, items (un renglón por producto), cantidad_items, origen, mensaje_cliente (texto ya armado para el cliente) y notificacion_equipo (texto para el equipo).'
          : 'Campos que recibe n8n: evento, telefono (solo dígitos), numero, estado, tipoEntrega (delivery o takeaway, como Toque), total, nombre, tipo, entrega, subtotal, envio, medioPago, direccion, mesa, observaciones, motivoCancelacion, tiempoEstimado, items, origen, mensaje_cliente y notificacion_equipo.'}</p>
        <div className="space-y-2 pt-1">
          <p className="text-xs text-rs-muted">Estados que avisan:</p>
          {ESTADOS_AVISO_PEDIDO.map((e) => (
            <label key={e} className="flex cursor-pointer items-center gap-3 text-sm">
              <input type="checkbox" name={'avisop_' + e} defaultChecked={config.estados.includes(e)} className="h-4 w-4 accent-[#c8e62b]" />
              <span className="font-medium">{TITULO_ESTADO_PEDIDO[e] ?? labelEstadoPedido(e)}</span>
            </label>
          ))}
        </div>
        <Guardar pending={pending} />
      </form>
      {config.disponible && <PruebaWebhook accion={probarWebhookPedidos} ejemplo="aviso de pedido" />}
    </div>
  )
}

function WebhookSedeForm({ sede, estadosNegocio, negocioListo }: { sede: SedeWebhookUI; estadosNegocio: string[]; negocioListo: boolean }) {
  const { state, pending, formProps } = useAccionFormulario(guardarWebhookSede)
  useResultado(state, `Webhook de ${sede.nombre} guardado`)
  const confirmar = useConfirm()
  const toast = useToast()
  const [destino, setDestino] = useState(sede.destino || 'n8n')
  const [quitando, setQuitando] = useState(false)
  const estados = sede.propio ? sede.estados : estadosNegocio
  const resumen = !sede.propio ? 'Usa la configuración del negocio' : sede.url ? `Webhook propio (${sede.destino === 'botconversa' ? 'BotConversa' : 'n8n'}) · ${sede.estados.length} estado${sede.estados.length === 1 ? '' : 's'}` : `Webhook del negocio · ${sede.estados.length} estado${sede.estados.length === 1 ? '' : 's'} propios`
  const quitar = async () => {
    if (!(await confirmar({ titulo: `Quitar la configuración de ${sede.nombre}`, texto: 'La sede vuelve a usar la URL y los estados del negocio.', confirmar: 'Quitar', peligro: true }))) return
    setQuitando(true)
    const r = await quitarWebhookSede(sede.id)
    setQuitando(false)
    toast(r.ok ? { texto: `${sede.nombre} vuelve a usar la configuración del negocio` } : { tipo: 'error', texto: r.error ?? 'No se pudo quitar' })
  }
  return (
    <details className="rounded-rs-lg border border-rs-border bg-rs-raised/30">
      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
        <span className="font-medium">{sede.nombre}</span>
        <span className="text-xs text-rs-muted">{resumen}</span>
      </summary>
      <div className="border-t border-rs-border p-3">
        <form {...formProps} className="space-y-3">
          <input type="hidden" name="sede_id" value={sede.id} />
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
            <label className="block text-sm"><span className="mb-1 block text-xs text-rs-muted">Destino</span>
              <select name="destino" value={destino} onChange={(e) => setDestino(e.target.value)} className="input w-full">
                <option value="n8n">n8n</option>
                <option value="botconversa">BotConversa</option>
              </select>
            </label>
            <label className="block text-sm"><span className="mb-1 block text-xs text-rs-muted">URL propia de la sede</span>
              <input name="url" type="text" inputMode="url" defaultValue={sede.url} placeholder="Vacío = usa la URL del negocio" autoComplete="off" spellCheck={false} className="input w-full" />
            </label>
          </div>
          <label className="block text-sm"><span className="mb-1 block text-xs text-rs-muted">Secreto propio {destino === 'n8n' ? '(n8n lo valida)' : '(opcional)'}; solo se usa si cargaste una URL propia</span>
            <input name="secreto" type="password" autoComplete="new-password" placeholder={sede.tieneSecreto ? '•••••••• (cargado; dejalo vacío para conservarlo)' : 'Sin secreto'} className="input w-full sm:max-w-md" />
          </label>
          {sede.tieneSecreto && (
            <label className="flex cursor-pointer items-center gap-3 text-sm text-rs-muted">
              <input type="checkbox" name="quitar_secreto" className="h-4 w-4 accent-[#c8e62b]" /> Quitar el secreto guardado
            </label>
          )}
          <div className="space-y-2">
            <p className="text-xs text-rs-muted">Estados habilitados en {sede.nombre}:</p>
            {ESTADOS_UI.map(({ e, titulo }) => (
              <label key={e} className="flex cursor-pointer items-center gap-3 text-sm">
                <input type="checkbox" name={'aviso_' + e} defaultChecked={estados.includes(e)} className="h-4 w-4 accent-[#c8e62b]" />
                <span className="font-medium">{titulo}</span>
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Guardar pending={pending} />
            {sede.propio && <button type="button" onClick={quitar} disabled={quitando} className="btn">{quitando ? 'Quitando…' : 'Volver a usar la del negocio'}</button>}
          </div>
        </form>
        {(sede.propio && sede.url) || negocioListo ? <PruebaWebhook sedeId={sede.id} /> : null}
      </div>
    </details>
  )
}

function PruebaWebhook({ sedeId, accion = probarWebhookCliente, ejemplo = 'aviso' }: { sedeId?: string; accion?: typeof probarWebhookCliente; ejemplo?: string }) {
  const { state, pending, formProps } = useAccionFormulario(accion)
  useResultado(state, 'Prueba enviada: el webhook respondió bien')
  const confirmar = useConfirm()
  const yaConfirmado = useRef(false)
  return (
    <form {...formProps} onSubmit={async (e) => {
      if (yaConfirmado.current) { yaConfirmado.current = false; formProps.onSubmit(e); return }
      e.preventDefault()
      const form = e.currentTarget
      const ok = await confirmar({ titulo: 'Enviar aviso de prueba', texto: `Se manda un ${ejemplo} de ejemplo (con prueba: true) al webhook. Si el flujo del otro lado ya está armado, le va a escribir un WhatsApp al número que indicaste. ¿Enviarlo?`, confirmar: 'Enviar prueba' })
      if (ok) { yaConfirmado.current = true; form.requestSubmit() }
    }} className="mt-4 rounded-rs-lg border border-rs-border bg-rs-raised/40 p-3">
      {sedeId && <input type="hidden" name="sede_id" value={sedeId} />}
      <p className="text-sm font-medium">Probar el webhook</p>
      <p className="mt-0.5 text-xs text-rs-muted">Usá tu propio teléfono: el mensaje de ejemplo le llega a ese número si el flujo está armado.</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input name="telefono_prueba" required inputMode="tel" placeholder="Ej. 5493415550000" aria-label="Teléfono de prueba" className="input w-56" />
        <button disabled={pending} className="btn">{pending && <Spinner />}{pending ? 'Enviando…' : 'Enviar prueba'}</button>
      </div>
    </form>
  )
}

export function FuncionesForm({ apagadoBot }: { apagadoBot: boolean }) {
  const f = useAccionFormulario(guardarFuncionesNegocio, { auto: true })
  const { state, formProps } = f
  return (
    <form {...formProps} className="mt-3 space-y-3">
      <label className="flex cursor-pointer items-start gap-3 text-sm">
        <input type="checkbox" name="apagado_bot" defaultChecked={apagadoBot} className="mt-0.5 h-4 w-4 accent-[#c8e62b]" />
        <span>
          <span className="font-medium">Botón de apagado del bot</span>
          <span className="block text-rs-muted">Muestra el botón para apagar y encender el bot de WhatsApp a dueños, administradores y encargados. Si se deshabilita, el bot queda siempre encendido.</span>
        </span>
      </label>
      <EstadoGuardado estado={estadoDeFormulario(f)} />
      {state && !state.ok && <p role="alert" className="text-sm text-rs-danger">{state.error}</p>}
    </form>
  )
}

/** Solo superadmin: sesiones de WhatsApp (WAHA) del negocio. Habilitan la pestaña «Conexión» (reconectar con QR). */
export function SesionesWahaForm({ texto }: { texto: string }) {
  const f = useAccionFormulario(guardarSesionesWaha)
  const { state, pending, formProps } = f
  return (
    <form {...formProps} className="mt-4 space-y-2 border-t border-rs-border pt-4">
      <label htmlFor="waha_sesiones" className="block text-sm font-medium">Conexión de WhatsApp (WAHA)</label>
      <p className="text-sm text-rs-muted">Una sesión por línea: <code className="rounded bg-rs-raised px-1">Sesion | Etiqueta | Número esperado</code> (etiqueta y número son opcionales). Habilita la pestaña «Conexión» para dueños, administradores y encargados. Vacío = sin pestaña.</p>
      <textarea id="waha_sesiones" name="sesiones" rows={3} defaultValue={texto} placeholder="GranVia | Reservas y atención | 5493416813458" spellCheck={false} className="input w-full font-mono text-sm" />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="btn btn-sm btn-primary">{pending ? <Spinner size={12} /> : null}Guardar conexiones</button>
        {state?.ok && !pending && <span role="status" className="text-sm text-rs-ok">Guardado</span>}
      </div>
      {state && !state.ok && <p role="alert" className="text-sm text-rs-danger">{state.error}</p>}
    </form>
  )
}

// ---------------------------------------------------------------------------
// Sedes y ubicaciones
// ---------------------------------------------------------------------------
export interface SedeEditable { id: string; nombre: string; whatsapp_nro: string | null; aforo_maximo_reservas: number | null; activa: boolean; direccion: string | null; telefono: string | null; maps_url: string | null; numeracion_propia?: boolean }

function SedeForm({ sede, onDone }: { sede?: SedeEditable; onDone: () => void }) {
  const { state, pending, formProps } = useAccionFormulario(guardarSede)
  const toast = useToast()
  useEffect(() => { if (state?.ok) { toast({ texto: sede ? 'Sede guardada' : 'Sede creada' }); onDone() } }, [state]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form {...formProps} className="grid grid-cols-2 gap-3">
      {sede && <input type="hidden" name="id" value={sede.id} />}
      <div className="col-span-2"><label className="label" htmlFor="s_nombre">Nombre de la sede *</label><input id="s_nombre" name="nombre" defaultValue={sede?.nombre ?? ''} className="input w-full" required /></div>
      <div className="col-span-2"><TelefonoInput name="whatsapp_nro" label="WhatsApp de la sede" defaultValue={sede?.whatsapp_nro ?? ''} /></div>
      <div className="col-span-2 sm:col-span-1"><label className="label" htmlFor="s_aforo">Aforo total por día</label><input id="s_aforo" name="aforo" type="number" min={1} placeholder="Usa el del negocio" defaultValue={sede?.aforo_maximo_reservas ?? ''} className="input w-full" /></div>
      <p className="col-span-2 -mt-1 text-xs text-rs-muted">Varias sedes pueden compartir el mismo WhatsApp: en ese caso el bot pregunta de qué sede es la reserva.</p>
      <div className="col-span-2"><label className="label" htmlFor="s_dir">Dirección</label><input id="s_dir" name="direccion" placeholder="Calle y número, localidad" defaultValue={sede?.direccion ?? ''} className="input w-full" /></div>
      <div className="col-span-2"><TelefonoInput name="telefono" label="Teléfono de contacto" defaultValue={sede?.telefono ?? ''} /></div>
      <div className="col-span-2"><label className="label" htmlFor="s_maps">Link de Google Maps</label><input id="s_maps" name="maps_url" type="url" placeholder="https://maps.app.goo.gl/…" defaultValue={sede?.maps_url ?? ''} className="input w-full" /></div>
      <p className="col-span-2 -mt-1 text-xs text-rs-muted">La dirección, el teléfono y el link quedan guardados; por ahora el bot no los usa.</p>
      <label className="col-span-2 flex items-start gap-2 text-sm"><input type="checkbox" name="numeracion_propia" defaultChecked={sede?.numeracion_propia ?? false} className="mt-0.5 h-4 w-4 accent-[#c8e62b]" /><span><span className="font-medium">Numerar las reservas de esta sede desde #1</span><span className="block text-xs text-rs-muted">El código de reserva que ve el cliente y tu equipo cuenta aparte en esta sede (#1, #2, #3…). Las reservas que ya tiene no cambian; las nuevas empiezan desde #1.</span></span></label>
      {state && !state.ok && <p role="alert" className="col-span-2 animate-fade-in text-sm text-rs-danger">{state.error}</p>}
      <div className="col-span-2 flex justify-end gap-2">
        <button type="button" onClick={onDone} className="btn">Cancelar</button>
        <Guardar pending={pending}>{sede ? 'Guardar' : 'Crear sede'}</Guardar>
      </div>
    </form>
  )
}

export function SedesPanel({ sedes, puedeCrear }: { sedes: SedeEditable[]; puedeCrear: boolean }) {
  const [nueva, setNueva] = useState(false)
  const [edit, setEdit] = useState<SedeEditable | null>(null)
  const [pending, start] = useTransition()
  const confirmar = useConfirm()
  const toast = useToast()
  const correr = (fn: () => Promise<ActionResult>, ok: string) => start(async () => { const r = await fn(); toast(r.ok ? { texto: ok } : { tipo: 'error', texto: r.error ?? 'Ocurrió un error' }) })
  return (
    <div>
      <ul className="divide-y divide-rs-border/60">
        {sedes.map((x, i) => (
          <li key={x.id} className="reveal flex flex-wrap items-center justify-between gap-3 py-3 text-sm" style={{ ['--i' as string]: i }}>
            <span className={'flex items-start gap-3 ' + (x.activa ? '' : 'opacity-60')}>
              <span className="mt-0.5 rounded-full bg-rs-raised p-1.5 text-rs-lime"><MapPin size={14} /></span>
              <span>
                <span className="font-medium">{x.nombre}</span>
                {!x.activa && <span className="ml-2 badge bg-rs-raised text-rs-muted">Desactivada</span>}
                <span className="block text-xs text-rs-muted">WhatsApp {x.whatsapp_nro ?? 'sin cargar'} · aforo {x.aforo_maximo_reservas ?? 'del negocio'}{x.direccion ? ` · ${x.direccion}` : ''}</span>
              </span>
            </span>
            <span className="flex gap-1.5">
              <button onClick={() => setEdit(x)} className="btn btn-sm"><Pencil size={13} /> Editar</button>
              <button disabled={pending} onClick={() => correr(() => alternarSede(x.id, !x.activa), x.activa ? 'Sede desactivada' : 'Sede reactivada')} className="btn btn-sm">{x.activa ? 'Desactivar' : 'Reactivar'}</button>
              <button
                disabled={pending}
                onClick={async () => { if (await confirmar({ titulo: `¿Eliminar la sede ${x.nombre}?`, texto: 'Solo se puede si no tiene reservas. Si las tiene, desactivala.', confirmar: 'Eliminar', peligro: true })) correr(() => eliminarSede(x.id), 'Sede eliminada') }}
                aria-label={`Eliminar ${x.nombre}`} className="btn btn-sm btn-danger"
              ><Trash2 size={13} /></button>
            </span>
          </li>
        ))}
      </ul>
      {puedeCrear && <button onClick={() => setNueva(true)} className="btn btn-sm mt-3"><Plus size={14} /> Nueva sede</button>}
      <p className="mt-2 text-xs text-rs-muted">Desactivar oculta la sede de selectores y formularios pero conserva sus reservas. Eliminar solo funciona en sedes sin reservas.</p>
      {nueva && <Modal titulo="Nueva sede" onClose={() => setNueva(false)}><SedeForm onDone={() => setNueva(false)} /></Modal>}
      {edit && <Modal titulo={`Editar ${edit.nombre}`} onClose={() => setEdit(null)}><SedeForm sede={edit} onDone={() => setEdit(null)} /></Modal>}
    </div>
  )
}

export function UbicacionesPanel({ ubicaciones, sedes, puedeTodas }: { ubicaciones: { id: string; nombre: string; sucursal_id: string | null }[]; sedes: { id: string; nombre: string }[]; puedeTodas: boolean }) {
  const { state, pending, formProps } = useAccionFormulario(guardarUbicacion, { reiniciar: true })
  useResultado(state, 'Ubicación agregada')
  const [borrando, start] = useTransition()
  const confirmar = useConfirm()
  const toast = useToast()
  const nombreSede = (id: string | null) => (id ? sedes.find((x) => x.id === id)?.nombre ?? 'otra sede' : null)
  return (
    <div>
      <ul className="flex flex-wrap gap-2">
        {ubicaciones.length === 0 && <li className="text-sm text-rs-muted">Sin ubicaciones: el formulario de reservas no las pide.</li>}
        {ubicaciones.map((u, i) => (
          <li key={u.id} className="reveal inline-flex items-center gap-2 rounded-full bg-rs-raised px-3 py-1 text-sm" style={{ ['--i' as string]: i }}>
            {ubicaciones.length > 1 && <span className="mr-0.5 inline-flex items-center text-rs-muted"><span className="mr-1 text-xs tabular-nums" title="Orden en que se llena con «cualquier ubicación disponible»">{i + 1}</span>
              <button disabled={borrando || i === 0} onClick={() => start(async () => { const r = await moverUbicacion(u.id, 'subir'); if (!r.ok) toast({ tipo: 'error', texto: r.error ?? 'Error' }) })} aria-label={`Subir ${u.nombre}`} className="rounded p-0.5 transition hover:text-rs-text disabled:opacity-30"><ArrowUp size={13} /></button>
              <button disabled={borrando || i === ubicaciones.length - 1} onClick={() => start(async () => { const r = await moverUbicacion(u.id, 'bajar'); if (!r.ok) toast({ tipo: 'error', texto: r.error ?? 'Error' }) })} aria-label={`Bajar ${u.nombre}`} className="rounded p-0.5 transition hover:text-rs-text disabled:opacity-30"><ArrowDown size={13} /></button></span>}
            {u.nombre}{sedes.length > 0 && <span className="text-xs text-rs-muted">· {nombreSede(u.sucursal_id) ?? 'todas las sedes'}</span>}
            <button
              disabled={borrando}
              onClick={async () => { if (await confirmar({ titulo: `¿Quitar la ubicación ${u.nombre}?`, confirmar: 'Quitar', peligro: true })) start(async () => { const r = await borrarUbicacion(u.id); toast(r.ok ? { texto: 'Ubicación quitada' } : { tipo: 'error', texto: r.error ?? 'Error' }) }) }}
              aria-label={`Quitar ${u.nombre}`} className="text-rs-muted transition hover:text-rs-danger"
            >×</button>
          </li>
        ))}
      </ul>
      <form {...formProps} className="mt-3 flex flex-wrap items-center gap-2">
        <input name="nombre" placeholder="Ej. TERRAZA" aria-label="Nueva ubicación" className="input" required />
        {sedes.length > 0 && (
          <select name="sucursal_id" aria-label="Sede de la ubicación" className="input" defaultValue={puedeTodas ? '' : sedes[0].id}>
            {puedeTodas && <option value="">Todas las sedes</option>}
            {sedes.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select>
        )}
        <button disabled={pending} className="btn">{pending && <Spinner />}Agregar</button>
      </form>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Pausa automática de chats (negocios con el control del bot)
// ---------------------------------------------------------------------------
const MOTIVOS_FORM: { clave: keyof PausaAuto; titulo: string; ayuda: string }[] = [
  { clave: 'consulta', titulo: 'Consulta o reclamo', ayuda: 'Cuando el cliente hace una consulta o un reclamo y el bot lo deriva a una persona.' },
  { clave: 'reserva', titulo: 'Solicitud de reserva', ayuda: 'Cuando el bot deriva una reserva para que la confirme alguien del local.' },
  { clave: 'otro', titulo: 'Otro motivo', ayuda: 'Cualquier otra pausa del bot.' },
]

function FilaPausa({ clave, titulo, ayuda, minutos }: { clave: string; titulo: string; ayuda: string; minutos: number | null }) {
  const ini = partirMinutos(minutos)
  const [modo, setModo] = useState(minutos ? 'tiempo' : 'indefinida')
  return (
    <div className="rounded-rs-lg border border-rs-border bg-rs-raised/30 p-3">
      <p className="text-sm font-medium">{titulo}</p>
      <p className="text-xs text-rs-muted">{ayuda}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select name={clave + '_modo'} value={modo} onChange={(e) => setModo(e.target.value)} aria-label={`Pausa de ${titulo}`} className="input">
          <option value="indefinida">Indefinida (se reactiva a mano)</option>
          <option value="tiempo">Reactivar solo después de…</option>
        </select>
        {modo === 'tiempo' && (
          <>
            <input name={clave + '_valor'} type="number" min={1} step="any" defaultValue={ini.valor} placeholder="Ej. 2" aria-label={`Duración de la pausa de ${titulo}`} className="input w-24" />
            <select name={clave + '_unidad'} defaultValue={ini.unidad} aria-label="Unidad" className="input">
              {UNIDADES_PAUSA.map((u) => <option key={u.v} value={u.v}>{u.l}</option>)}
            </select>
          </>
        )}
      </div>
    </div>
  )
}

export function PausaAutoForm({ config }: { config: PausaAuto }) {
  const f = useAccionFormulario(guardarPausaAuto, { auto: true })
  const { state, formProps } = f
  const toast = useToast()
  useEffect(() => {
    if (state?.ok && state.cantidad) toast({ texto: `Se aplicó a ${state.cantidad} chat${state.cantidad === 1 ? '' : 's'} que ya estaban pausados` })
  }, [state]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form {...formProps} className="mt-4 space-y-3" noValidate>
      {MOTIVOS_FORM.map((m) => <FilaPausa key={m.clave} clave={m.clave} titulo={m.titulo} ayuda={m.ayuda} minutos={config[m.clave]} />)}
      <p className="text-xs text-rs-muted">El tiempo se cuenta desde que el bot pausa el chat. Pasado ese plazo, el bot vuelve a atender ese chat <strong className="font-semibold text-rs-text">cuando el cliente escribe de nuevo</strong>. Hasta entonces el chat deja de figurar como pausado en el panel. Los cambios también se aplican a los chats que ya están pausados.</p>
      <EstadoGuardado estado={estadoDeFormulario(f)} />
      {state && !state.ok && <p role="alert" className="text-sm text-rs-danger">{state.error}</p>}
    </form>
  )
}
