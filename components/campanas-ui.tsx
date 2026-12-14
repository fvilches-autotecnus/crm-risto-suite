'use client'

import { ThOrden, type OrdenTabla } from '@/components/th-orden'
import Link from 'next/link'
import { useEffect, useState, useTransition } from 'react'
import { Megaphone, Pencil, Plus, Send, Trash2 } from 'lucide-react'
import { eliminarCampana, eliminarEnvio, guardarCampana, registrarEnvios } from '@/app/(panel)/campanas-actions'
import { useConfirm, useToast } from '@/components/feedback'
import GenerarIACampana from '@/components/generar-ia-campana'
import { FechaInput, HoraInput } from '@/components/inputs'
import Modal from '@/components/modal'
import { useAccionFormulario } from '@/components/use-accion-formulario'
import { EstadoVacio, Spinner } from '@/components/ui'
import { ESTADOS_CAMPANA, MODOS_CAMPANA, TIPOS_CAMPANA, labelEstadoCampana, labelModoCampana, labelTipoCampana, pct, type Campana, type Envio, type Interaccion, type ResumenCampana, type ResumenInteracciones } from '@/lib/campanas'
import { fechaHoraLarga } from '@/lib/fechas'
import { useZona } from '@/components/zona'
import TelefonoWA from '@/components/telefono-wa'

// ---------------------------------------------------------------------------
// Insignias
// ---------------------------------------------------------------------------
export function BadgeCampana({ estado }: { estado: string }) {
  const [cls, dot] = estado === 'activa' ? ['bg-rs-ok/15 text-rs-ok', 'bg-rs-ok'] : estado === 'pausada' ? ['bg-rs-warn/15 text-rs-warn', 'bg-rs-warn'] : ['bg-rs-muted/20 text-rs-muted', 'bg-rs-muted']
  return <span className={'badge ' + cls}><span className={'h-1.5 w-1.5 rounded-full ' + dot} />{labelEstadoCampana(estado)}</span>
}

export function BadgeModo({ modo }: { modo: string }) {
  const auto = modo === 'automatica'
  return <span className={'badge ' + (auto ? 'bg-rs-lime/15 text-rs-lime' : 'bg-rs-raised text-rs-muted')}>{labelModoCampana(modo)}</span>
}

// ---------------------------------------------------------------------------
// Alta / edición de campañas
// ---------------------------------------------------------------------------
function CampanaForm({ campana, onDone }: { campana?: Campana; onDone: () => void }) {
  const { state, pending, formProps } = useAccionFormulario(guardarCampana, { okTexto: campana ? 'Campaña actualizada' : 'Campaña creada' })
  const tipoConocido = !campana || TIPOS_CAMPANA.some((t) => t.value === campana.tipo)
  const [tipo, setTipo] = useState(campana ? (tipoConocido ? campana.tipo : 'otro_texto') : 'promocion')
  // el mensaje y la plantilla elegida se pueden completar con "Generar con IA"
  const [mensaje, setMensaje] = useState(campana?.mensaje ?? '')
  const [plantillaId, setPlantillaId] = useState<string | null>(campana?.plantilla_id ?? null)
  const [variables, setVariables] = useState<Record<string, string> | null>(campana?.variables ?? null)
  useEffect(() => { if (state?.ok) onDone() }, [state]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form {...formProps} className="grid grid-cols-2 gap-3" noValidate>
      {campana && <input type="hidden" name="id" value={campana.id} />}
      <input type="hidden" name="plantilla_id" value={plantillaId ?? ''} />
      <input type="hidden" name="variables" value={variables ? JSON.stringify(variables) : ''} />
      <div className="col-span-2"><label className="label" htmlFor="c_nombre">Nombre de la campaña *</label><input id="c_nombre" name="nombre" defaultValue={campana?.nombre ?? ''} placeholder="Ej. Promo de cumple" maxLength={120} className="input w-full" required /></div>
      <div>
        <label className="label" htmlFor="c_modo">Modo</label>
        <select id="c_modo" name="modo" defaultValue={campana?.modo ?? 'manual'} className="input w-full">
          {MODOS_CAMPANA.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="c_estado">Estado</label>
        <select id="c_estado" name="estado" defaultValue={campana?.estado ?? 'activa'} className="input w-full">
          {ESTADOS_CAMPANA.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
        </select>
      </div>
      <p className="col-span-2 -mt-1 text-xs text-rs-muted">Automática: la dispara un flujo (por ejemplo, de n8n). Manual: la hace una persona.</p>
      <div className="col-span-2">
        <label className="label" htmlFor="c_tipo">Tipo</label>
        <select id="c_tipo" name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} className="input w-full">
          {TIPOS_CAMPANA.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          <option value="otro_texto">Otro tipo…</option>
        </select>
      </div>
      {tipo === 'otro_texto' && <div className="col-span-2"><label className="label" htmlFor="c_tipo_otro">Nombre del tipo</label><input id="c_tipo_otro" name="tipo_otro" defaultValue={!tipoConocido ? campana?.tipo.replace(/_/g, ' ') : ''} placeholder="Ej. reactivación" className="input w-full" /></div>}
      <div><label className="label" htmlFor="c_ini">Desde</label><FechaInput id="c_ini" name="fecha_inicio" defaultValue={campana?.fecha_inicio ?? ''} /></div>
      <div><label className="label" htmlFor="c_fin">Hasta</label><FechaInput id="c_fin" name="fecha_fin" defaultValue={campana?.fecha_fin ?? ''} /></div>
      <div className="col-span-2"><label className="label" htmlFor="c_msg">Mensaje</label><textarea id="c_msg" name="mensaje" rows={4} value={mensaje} onChange={(e) => setMensaje(e.target.value)} placeholder="Texto o plantilla que se envía (opcional)" className="input w-full" /></div>
      <GenerarIACampana tipo={tipo === 'otro_texto' ? 'otra' : tipo} plantillaId={plantillaId} variables={variables} onUsar={(u) => { setMensaje(u.mensaje); setPlantillaId(u.plantilla_id); setVariables(u.variables) }} onQuitarPlantilla={() => { setPlantillaId(null); setVariables(null) }} />
      {state && !state.ok && <p role="alert" className="col-span-2 animate-fade-in text-sm text-rs-danger">{state.error}</p>}
      <div className="col-span-2 flex justify-end gap-2">
        <button type="button" onClick={onDone} className="btn">Cancelar</button>
        <button disabled={pending} className="btn btn-primary">{pending && <Spinner />}{pending ? 'Guardando…' : campana ? 'Guardar cambios' : 'Crear campaña'}</button>
      </div>
    </form>
  )
}

export function NuevaCampanaBtn() {
  const [abierto, setAbierto] = useState(false)
  return (
    <>
      <button onClick={() => setAbierto(true)} className="btn btn-primary"><Plus size={16} />Nueva campaña</button>
      {abierto && <Modal titulo="Nueva campaña" onClose={() => setAbierto(false)}><CampanaForm onDone={() => setAbierto(false)} /></Modal>}
    </>
  )
}

export function EditarCampanaBtn({ campana, etiqueta = false }: { campana: Campana; etiqueta?: boolean }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <>
      <button onClick={() => setAbierto(true)} aria-label="Editar campaña" className="btn btn-sm"><Pencil size={13} />{etiqueta && 'Editar'}</button>
      {abierto && <Modal titulo="Editar campaña" onClose={() => setAbierto(false)}><CampanaForm campana={campana} onDone={() => setAbierto(false)} /></Modal>}
    </>
  )
}

export function EliminarCampanaBtn({ campana, volverA, etiqueta = false }: { campana: Campana; volverA?: string; etiqueta?: boolean }) {
  const [pending, start] = useTransition()
  const confirmar = useConfirm()
  const toast = useToast()
  const borrar = async () => {
    if (!(await confirmar({ titulo: `¿Eliminar la campaña “${campana.nombre}”?`, texto: 'Se borra también todo su historial de envíos. Si solo querés dejar de usarla, pasala a Finalizada.', confirmar: 'Eliminar', peligro: true }))) return
    start(async () => {
      const r = await eliminarCampana(campana.id)
      toast(r.ok ? { texto: 'Campaña eliminada' } : { tipo: 'error', texto: r.error ?? 'Error' })
      if (r.ok && volverA) window.location.assign(volverA)
    })
  }
  return <button disabled={pending} onClick={borrar} aria-label="Eliminar campaña" className="btn btn-sm btn-danger"><Trash2 size={13} />{etiqueta && 'Eliminar'}</button>
}

// ---------------------------------------------------------------------------
// Registrar envíos (carga manual)
// ---------------------------------------------------------------------------
function EnviosForm({ campanaId, onDone }: { campanaId: string; onDone: () => void }) {
  const { state, pending, formProps } = useAccionFormulario(registrarEnvios, { okTexto: 'Envíos registrados' })
  const [cantidad, setCantidad] = useState('1')
  const varios = Number(cantidad) > 1
  useEffect(() => { if (state?.ok) onDone() }, [state]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form {...formProps} className="grid grid-cols-2 gap-3" noValidate>
      <input type="hidden" name="campana_id" value={campanaId} />
      <div className="col-span-2">
        <label className="label" htmlFor="e_cant">Cantidad de mensajes</label>
        <input id="e_cant" name="cantidad" type="number" min={1} max={5000} value={cantidad} onChange={(e) => setCantidad(e.target.value)} className="input w-full sm:w-40" />
      </div>
      {varios
        ? <p className="col-span-2 rounded-rs border border-rs-border bg-rs-raised/40 px-3 py-2 text-xs text-rs-muted">Se cargan {Number(cantidad)} envíos sin destinatario, solo para llevar la cuenta. Para guardar a qué cliente se le mandó, cargalos de a uno.</p>
        : <>
            <div><label className="label" htmlFor="e_nombre">Nombre</label><input id="e_nombre" name="nombre" placeholder="Opcional" className="input w-full" /></div>
            <div><label className="label" htmlFor="e_tel">Teléfono</label><input id="e_tel" name="telefono" inputMode="tel" placeholder="Ej. 5493415550000" className="input w-full" /></div>
          </>}
      <div><label className="label" htmlFor="e_fecha">Fecha del envío</label><FechaInput id="e_fecha" name="fecha" /></div>
      <div><label className="label" htmlFor="e_hora">Hora</label><HoraInput id="e_hora" name="hora" defaultValue="12:00" /></div>
      <div className="col-span-2"><label className="label" htmlFor="e_det">Detalle</label><input id="e_det" name="detalle" placeholder="Opcional" className="input w-full" /></div>
      <p className="col-span-2 -mt-1 text-xs text-rs-muted">Si no completás la fecha, se usa el momento actual.</p>
      {state && !state.ok && <p role="alert" className="col-span-2 animate-fade-in text-sm text-rs-danger">{state.error}</p>}
      <div className="col-span-2 flex justify-end gap-2">
        <button type="button" onClick={onDone} className="btn">Cancelar</button>
        <button disabled={pending} className="btn btn-primary">{pending && <Spinner />}{pending ? 'Registrando…' : varios ? `Registrar ${Number(cantidad)} envíos` : 'Registrar envío'}</button>
      </div>
    </form>
  )
}

export function RegistrarEnviosBtn({ campanaId, chico = false }: { campanaId: string; chico?: boolean }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <>
      <button onClick={() => setAbierto(true)} className={'btn ' + (chico ? 'btn-sm' : 'btn-primary')}><Send size={chico ? 13 : 15} />Registrar envíos</button>
      {abierto && <Modal titulo="Registrar envíos" onClose={() => setAbierto(false)}><EnviosForm campanaId={campanaId} onDone={() => setAbierto(false)} /></Modal>}
    </>
  )
}

// ---------------------------------------------------------------------------
// Lista de campañas (con sus totales del período)
// ---------------------------------------------------------------------------
export function ListaCampanas({ campanas, resumen, interacciones, editable, puedeEliminar, dias, orden }: { orden?: OrdenTabla; campanas: Campana[]; resumen: Record<string, ResumenCampana>; interacciones: Record<string, ResumenInteracciones>; editable: boolean; puedeEliminar: boolean; dias: number }) {
  const zona = useZona()
  const Th = ({ campo, primero, className, children }: { campo: string; primero?: 'asc' | 'desc'; className?: string; children: React.ReactNode }) => orden
    ? <ThOrden ruta={orden.ruta} params={orden.params} campo={campo} orden={orden.actual} primero={primero} className={className}>{children}</ThOrden>
    : <th className={('th ' + (className ?? '')).trim()}>{children}</th>
  if (campanas.length === 0) {
    return <div className="card"><EstadoVacio icono={<Megaphone size={26} />} titulo="No hay campañas para mostrar" texto={editable ? 'Creá una con “Nueva campaña”. Después vas a poder ver cuántos mensajes se enviaron y a qué clientes.' : 'Cuando la automatización empiece a enviar mensajes, las campañas van a aparecer acá.'} /></div>
  }
  const r = (c: Campana): ResumenCampana => resumen[c.id] ?? { campana_id: c.id, enviados: 0, clientes: 0, ultimo_envio: null }
  // «123 · 45%» sobre los envíos con seguimiento; sin seguimiento no hay dato
  const medida = (c: Campana, n: (i: ResumenInteracciones) => number) => { const i = interacciones[c.id]; return i && i.con_seguimiento > 0 ? <>{n(i)} <span className="text-xs text-rs-muted">· {pct(n(i), i.con_seguimiento)}%</span></> : <span className="text-rs-muted">—</span> }
  const acciones = (c: Campana) => editable && (
    <div className="flex justify-end gap-1.5">
      <EditarCampanaBtn campana={c} />
      {puedeEliminar && <EliminarCampanaBtn campana={c} />}
    </div>
  )
  return (
    <>
      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full min-w-[1020px]">
          <thead className="border-b border-rs-border"><tr><Th campo="nombre">Campaña</Th><Th campo="tipo">Tipo</Th><Th campo="modo">Modo</Th><Th campo="estado">Estado</Th><Th campo="enviados" primero="desc" className="text-right">Enviados ({dias} d)</Th><Th campo="clientes" primero="desc" className="text-right">Clientes</Th><Th campo="entregados" primero="desc" className="text-right">Entregados</Th><Th campo="leidos" primero="desc" className="text-right">Leídos</Th><Th campo="respondieron" primero="desc" className="text-right">Respondieron</Th><Th campo="ultimo" primero="desc">Último envío</Th>{editable && <th className="th text-right">Acciones</th>}</tr></thead>
          <tbody>
            {campanas.map((c, i) => {
              const x = r(c)
              return (
                <tr key={c.id} className="reveal border-b border-rs-border/60 transition-colors last:border-0 hover:bg-rs-raised/50" style={{ ['--i' as string]: Math.min(i, 12) }}>
                  <td className="td"><Link href={`/campanas/${c.id}`} className="font-semibold text-rs-lime hover:underline">{c.nombre}</Link></td>
                  <td className="td text-rs-muted">{labelTipoCampana(c.tipo)}</td>
                  <td className="td"><BadgeModo modo={c.modo} /></td>
                  <td className="td"><BadgeCampana estado={c.estado} /></td>
                  <td className="td text-right font-semibold tabular-nums">{x.enviados}</td>
                  <td className="td text-right tabular-nums">{x.clientes}</td>
                  <td className="td text-right tabular-nums">{medida(c, (i) => i.entregados)}</td>
                  <td className="td text-right tabular-nums">{medida(c, (i) => i.leidos)}</td>
                  <td className="td text-right tabular-nums">{medida(c, (i) => i.respondieron)}</td>
                  <td className="td whitespace-nowrap text-xs text-rs-muted">{x.ultimo_envio ? fechaHoraLarga(x.ultimo_envio, zona) : 'Sin envíos'}</td>
                  {editable && <td className="td">{acciones(c)}</td>}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <ul className="space-y-3 md:hidden">
        {campanas.map((c, i) => {
          const x = r(c)
          return (
            <li key={c.id} className="reveal card p-4" style={{ ['--i' as string]: Math.min(i, 8) }}>
              <div className="flex items-start justify-between gap-3">
                <Link href={`/campanas/${c.id}`} className="font-semibold text-rs-lime">{c.nombre}</Link>
                <BadgeCampana estado={c.estado} />
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-rs-muted"><BadgeModo modo={c.modo} />{labelTipoCampana(c.tipo)} · {x.ultimo_envio ? `último envío ${fechaHoraLarga(x.ultimo_envio, zona)}` : 'sin envíos'}</p>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                {[['Enviados', x.enviados], ['Clientes', x.clientes], ['Entregados', medida(c, (i) => i.entregados)], ['Leídos', medida(c, (i) => i.leidos)], ['Respondieron', medida(c, (i) => i.respondieron)]].map(([l, n]) => <div key={l as string}><dd className="text-lg font-bold tabular-nums">{n}</dd><dt className="text-[10px] uppercase tracking-wide text-rs-muted">{l}</dt></div>)}
              </dl>
              {editable && <div className="mt-3 border-t border-rs-border/60 pt-3">{acciones(c)}</div>}
            </li>
          )
        })}
      </ul>
    </>
  )
}

// ---------------------------------------------------------------------------
// Lista de envíos de una campaña: a qué clientes se les mandó y cuándo
// ---------------------------------------------------------------------------
export function ListaEnvios({ envios, interacciones, editable, puedeEliminar }: { envios: Envio[]; interacciones: Record<string, Interaccion>; editable: boolean; puedeEliminar: boolean }) {
  const zona = useZona()
  const [pending, start] = useTransition()
  const confirmar = useConfirm()
  const toast = useToast()
  const borrar = async (e: Envio) => {
    if (!(await confirmar({ titulo: '¿Eliminar este envío?', texto: 'Se borra del historial y deja de contar en los totales.', confirmar: 'Eliminar', peligro: true }))) return
    start(async () => { const r = await eliminarEnvio(e.id); toast(r.ok ? { texto: 'Envío eliminado' } : { tipo: 'error', texto: r.error ?? 'Error' }) })
  }
  if (envios.length === 0) return <div className="card"><EstadoVacio icono={<Send size={26} />} titulo="No hay envíos en este período" texto="Probá con un período más largo." /></div>
  const cliente = (e: Envio) => e.cliente_id ? <Link href={`/clientes/${e.cliente_id}`} className="font-medium transition-colors hover:text-rs-lime">{e.nombre ?? 'Cliente'}</Link> : <span className="font-medium">{e.nombre ?? '—'}</span>
  const mostrarAcciones = puedeEliminar && editable
  // Estado de entrega + lo que contestó (la respuesta cuenta si llegó dentro de los 3 días del envío)
  const entrega = (e: Envio) => {
    const i = interacciones[e.id]
    if (!i || !i.seguimiento) return <span className="text-xs text-rs-muted">Sin seguimiento</span>
    const [txt, cls] = i.leido_en ? ['Leído', 'bg-rs-lime/15 text-rs-lime'] : i.entregado_en ? ['Entregado', 'bg-rs-ok/15 text-rs-ok'] : i.fallo ? ['No entregado', 'bg-rs-warn/15 text-rs-warn'] : ['Enviado', 'bg-rs-raised text-rs-muted']
    return (
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-1.5"><span className={'badge ' + cls} title={i.fallo ?? ''}>{txt}</span>{i.respondio_en && <span className="badge bg-rs-lav/15 text-rs-lav">Respondió</span>}{i.reaccion && !i.respondio_en && <span className="badge bg-rs-raised text-rs-muted" title="Reaccionó con un emoji">{i.reaccion}</span>}</div>
        {i.respuesta && <p className="max-w-[260px] truncate text-xs text-rs-muted" title={i.respuesta}>“{i.respuesta}”</p>}
      </div>
    )
  }
  return (
    <>
      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full min-w-[820px]">
          <thead className="border-b border-rs-border"><tr><th className="th">Enviado</th><th className="th">Cliente</th><th className="th">Teléfono</th><th className="th">Entrega</th><th className="th">Detalle</th>{mostrarAcciones && <th className="th text-right">Acciones</th>}</tr></thead>
          <tbody>
            {envios.map((e, i) => (
              <tr key={e.id} className="reveal border-b border-rs-border/60 last:border-0 hover:bg-rs-raised/50" style={{ ['--i' as string]: Math.min(i, 12) }}>
                <td className="td whitespace-nowrap text-xs text-rs-muted">{fechaHoraLarga(e.enviado_en, zona)}</td>
                <td className="td">{cliente(e)}</td>
                <td className="td text-rs-muted"><TelefonoWA tel={e.telefono} /></td>
                <td className="td">{entrega(e)}</td>
                <td className="td max-w-[260px] truncate text-rs-muted" title={e.detalle ?? ''}>{e.detalle ?? '—'}</td>
                {mostrarAcciones && <td className="td text-right"><button disabled={pending} onClick={() => borrar(e)} aria-label="Eliminar envío" className="btn btn-sm btn-danger"><Trash2 size={13} /></button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-3 md:hidden">
        {envios.map((e, i) => (
          <li key={e.id} className="reveal card p-4" style={{ ['--i' as string]: Math.min(i, 8) }}>
            <div className="flex items-start justify-between gap-3">{cliente(e)}<span className="text-xs text-rs-muted">{fechaHoraLarga(e.enviado_en, zona)}</span></div>
            <p className="mt-1 text-sm text-rs-muted"><TelefonoWA tel={e.telefono} vacio="Sin teléfono" /></p>
            <div className="mt-2">{entrega(e)}</div>
            {e.detalle && <p className="mt-1 text-xs text-rs-muted">{e.detalle}</p>}
            {mostrarAcciones && <div className="mt-3 border-t border-rs-border/60 pt-3 text-right"><button disabled={pending} onClick={() => borrar(e)} className="btn btn-sm btn-danger"><Trash2 size={13} />Eliminar</button></div>}
          </li>
        ))}
      </ul>
    </>
  )
}
