'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { CalendarPlus, Check, Columns3, Copy, Download, ImageIcon, MapPin, MessageSquareText, Minus, Paperclip, Pencil, Plus, Trash2, Users, UserX, X, UserCheck } from 'lucide-react'
import { marcarLlego } from '@/app/(panel)/fidelidad-actions'
import { guardarAsistencia } from '@/app/(panel)/asistencia-actions'
import DialogoAsistencia from '@/components/asistencia-dialogo'
import { cambiarEstadoReserva, consultarAforo, eliminarReserva, guardarReserva, mesasDeReserva, resolverAvisoSena, restaurarEstadoReserva, restaurarReserva, type ActionResult } from '@/app/(panel)/actions'
import { useConfirm, useToast } from '@/components/feedback'
import { FechaInput, HoraInput, NombreApellidoInput, TelefonoInput } from '@/components/inputs'
import { AvisoSenaPagada, MarcaSenaPagada } from '@/components/aviso-sena'
import DialogoCambioEstado, { type DatosCambio } from '@/components/dialogo-estado'
import MenuEstado, { PUNTO_ESTADO } from '@/components/menu-estado'
import Modal from '@/components/modal'
import { useAccionFormulario } from '@/components/use-accion-formulario'
import PlanoElegir from '@/components/plano-elegir'
import { EstadoVacio, Spinner } from '@/components/ui'
import { ThOrden, type OrdenTabla } from '@/components/th-orden'
import { fechaCorta, fechaHoraLarga, horaCorta, hoyEn } from '@/lib/fechas'
import { turnoDe, type TurnoElegible } from '@/lib/turnos-web'
import { resumenPromoElegida } from '@/lib/promos'
import { TIPOS_RESERVA, esEstadoAviso, numeroVisible, formatoMonto, labelEstado, labelTipo, type EstadoReserva, type Reserva } from '@/lib/reservas'
import type { ChequeoAforo } from '@/lib/aforo'
import { COLUMNAS_COOKIE, COLUMNAS_DEFECTO, COLUMNAS_OPCIONALES, type ColumnaClave } from '@/lib/columnas-reservas'
import { useFormatoHora, useZona } from '@/components/zona'
import TelefonoWA from '@/components/telefono-wa'
import { achicarImagen } from '@/lib/achicar-imagen'
import { MAX_BYTES_GUARDADO, MAX_COMPROBANTES } from '@/lib/comprobantes-limites'

const ESTADO_CLS: Record<string, string> = {
  nueva: 'bg-rs-lav/15 text-rs-lav',
  sin_revisar: 'bg-[#7dd3fc]/15 text-[#7dd3fc]',
  en_revision: 'bg-[#f0abfc]/15 text-[#f0abfc]',
  confirmada: 'bg-rs-ok/15 text-rs-ok',
  pendiente_pago: 'bg-rs-warn/15 text-rs-warn',
  revisar_pago: 'bg-[#ffb86b]/15 text-[#ffb86b]',
  cancelada: 'bg-rs-danger/15 text-rs-danger',
  no_show: 'bg-rs-muted/20 text-rs-muted',
}

/** Marca para las reservas que se cargaron a mano desde el CRM (no llegaron por el sitio ni por el bot). */
export function MarcaManual() {
  return <span className="badge ml-2 bg-rs-lav/15 align-middle text-rs-lav" title="Cargada a mano desde el CRM: no se le avisa al cliente">Manual</span>
}

/** La promo que eligió el cliente (con su precio de ese momento) y el enlace de campaña con el que entró, si los hay. */
export function DatosPromo({ r }: { r: Pick<Reserva, 'opcion' | 'campana'> }) {
  const promo = resumenPromoElegida(r.opcion)
  if (!promo && !r.campana) return null
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] leading-tight">
      {promo && <span className="font-semibold text-rs-lime" title="Promo elegida por el cliente">Promo: {promo}</span>}
      {r.campana && <span className="rounded-full bg-rs-lav/15 px-1.5 py-0.5 font-semibold text-rs-lav" title="Entró por un enlace de campaña">Campaña: {r.campana}</span>}
    </span>
  )
}

export function EstadoBadge({ estado }: { estado: string }) {
  return (
    <span className={'badge transition-colors ' + (ESTADO_CLS[estado] ?? 'bg-rs-raised text-rs-muted')}>
      <span className={'h-1.5 w-1.5 rounded-full ' + (PUNTO_ESTADO[estado] ?? 'bg-rs-muted')} />
      {labelEstado(estado)}
    </span>
  )
}

export interface OpcionesSede {
  sedes: { id: string; nombre: string }[]          // sedes a las que el usuario tiene acceso
  nombresSede: Record<string, string>              // id -> nombre de todas las sedes (para la tabla)
  sedeDefault: string | null                        // sede elegida en el selector del encabezado
  tipos: string[]                                   // tipos de reserva del catálogo + los que ya existen en los datos
  tiposEtiquetas: Record<string, string>           // clave -> nombre que configuró el negocio
  tiposActivos: string[]                            // los que se ofrecen al cargar una reserva
  alertaAforo: number                               // % del aforo a partir del cual se avisa
  rrpp?: string[] | null                                       // módulo RRPP: la lista para elegir (null = el negocio no lo usa)
  rrppDefecto?: string | null                                  // el que aparece puesto en una reserva nueva
  /** Turnos del negocio que trabaja sin horarios: se elige y se muestra el turno en lugar de la hora. */
  porTurno?: TurnoElegible[] | null
  conPlano: boolean                                 // el negocio tiene Salón y mesas con al menos un plano: se puede elegir mesa al cargar una reserva
  ubicaciones: { nombre: string; sucursal_id: string | null }[]   // sucursal_id null = vale para todas las sedes; lista vacía = el negocio no usa ubicaciones
  aviso: { disponible: boolean; estados: string[]; cobroSena?: boolean; sinWhatsapp?: boolean; porSede: Record<string, { disponible: boolean; estados: string[]; cobroSena?: boolean; sinWhatsapp?: boolean }> }   // aviso al cliente por WhatsApp: del negocio y, si la sede tiene los suyos, por sede
}

/** Cantidad con botones − y +, además de poder escribirla. */
function CantidadInput({ id, name, value, onChange }: { id: string; name: string; value: string; onChange: (v: string) => void }) {
  const n = Number(value) || 0
  const sumar = (d: number) => onChange(String(Math.max(1, n + d)))
  const boton = 'btn w-10 shrink-0 px-0'
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" onClick={() => sumar(-1)} disabled={n <= 1} aria-label="Restar una persona" className={boton}><Minus size={15} /></button>
      <input id={id} name={name} type="number" inputMode="numeric" min={1} value={value} onChange={(e) => onChange(e.target.value)} className="input w-full min-w-0 text-center tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" required />
      <button type="button" onClick={() => sumar(1)} aria-label="Sumar una persona" className={boton}><Plus size={15} /></button>
    </div>
  )
}

/** Seña de la reserva (dato operativo: no cambia el estado ni avisa nada) y los archivos de los comprobantes (hasta 10). */
function CampoSena({ reserva, onOcupado }: { reserva?: Reserva; onOcupado: (si: boolean) => void }) {
  const toast = useToast()
  const inicial = reserva?.monto_sena ? String(Number(reserva.monto_sena)) : ''
  const archivo = useRef<HTMLInputElement>(null)
  const [nuevos, setNuevos] = useState<{ f: File; nombre: string }[]>([])   // archivos para subir al guardar (las fotos ya achicadas)
  const [quitadas, setQuitadas] = useState<string[]>([])                   // rutas de los que la reserva ya tiene y se sacan al guardar
  const existentes = (reserva?.comprobantes ?? []).map((ruta, n) => ({ ruta, n })).filter((c) => !quitadas.includes(c.ruta))
  const total = existentes.length + nuevos.length

  // el campo de archivo es el que se envía: se vuelve a armar con todos los nuevos cada vez que cambia la lista
  const fijar = (lista: { f: File; nombre: string }[]) => {
    setNuevos(lista)
    if (archivo.current) { const dt = new DataTransfer(); lista.forEach((x) => dt.items.add(x.f)); archivo.current.files = dt.files }
  }
  const elegir = async (input: HTMLInputElement) => {
    const elegidos = [...(input.files ?? [])]
    if (!elegidos.length) return
    const lugar = Math.max(0, MAX_COMPROBANTES - total)
    if (elegidos.length > lugar) toast({ tipo: 'error', texto: `Una reserva puede tener hasta ${MAX_COMPROBANTES} comprobantes${lugar ? `: se agregan solo ${lugar}` : ''}` })
    onOcupado(true)
    try {
      const listos: { f: File; nombre: string }[] = []
      for (const f of elegidos.slice(0, lugar)) {
        // las fotos se achican en el navegador: así entran más archivos en un mismo guardado
        const chica = f.type.startsWith('image/') ? new File([await achicarImagen(f, 1800)], 'comprobante.webp', { type: 'image/webp' }) : f
        listos.push({ f: chica, nombre: f.name })
      }
      const lista = [...nuevos, ...listos]
      if (lista.reduce((suma, x) => suma + x.f.size, 0) > MAX_BYTES_GUARDADO) { fijar(nuevos); toast({ tipo: 'error', texto: 'Los archivos pesan más de 3,5 MB juntos. Guardá estos y subí el resto después.' }); return }
      fijar(lista)
    } catch { fijar(nuevos); toast({ tipo: 'error', texto: 'No se pudo leer el archivo. Probá con una foto JPG o PNG, o un PDF.' }) }
    finally { onOcupado(false) }
  }

  return (
    <>
      <div className="col-span-2 sm:col-span-2">
        <label className="label" htmlFor="monto_sena">Seña ($)</label>
        <input type="hidden" name="monto_sena_inicial" value={inicial} />
        <input id="monto_sena" name="monto_sena" type="number" inputMode="decimal" min={0} step="0.01" placeholder="Sin seña" defaultValue={inicial} className="input w-full" />
      </div>
      <div className="col-span-2 sm:col-span-4">
        <span className="label">Comprobantes de la seña{total ? ` (${total} de ${MAX_COMPROBANTES})` : ''}</span>
        <input type="hidden" name="quitar_comprobantes" value={quitadas.length ? JSON.stringify(quitadas) : ''} />
        <input ref={archivo} type="file" name="comprobante" multiple accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" aria-label="Archivos de los comprobantes" onChange={(e) => void elegir(e.currentTarget)} />
        <div className="flex min-h-10 flex-wrap items-center gap-2">
          {total < MAX_COMPROBANTES && <button type="button" onClick={() => archivo.current?.click()} className="btn btn-sm"><Paperclip size={13} />{total ? 'Agregar otro' : 'Subir archivo'}</button>}
          {!total && <span className="text-xs text-rs-muted">Imagen o PDF · hasta {MAX_COMPROBANTES}{quitadas.length ? ' · se quitan al guardar' : ''}</span>}
        </div>
        {total > 0 && (
          <ul className="mt-1 flex flex-col gap-1">
            {existentes.map((c) => (
              <li key={c.ruta} className="flex items-center gap-2 text-sm">
                <a href={`/comprobante/${reserva!.id}?n=${c.n}`} target="_blank" rel="noreferrer" className="text-rs-lime underline-offset-2 hover:underline">Ver comprobante {c.n + 1}</a>
                <button type="button" onClick={() => setQuitadas((q) => [...q, c.ruta])} className="btn btn-sm btn-danger"><X size={13} />Quitar</button>
              </li>
            ))}
            {nuevos.map((x, i) => (
              <li key={i} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 max-w-full truncate text-xs text-rs-muted">{x.nombre} · se sube al guardar</span>
                <button type="button" onClick={() => fijar(nuevos.filter((_, j) => j !== i))} className="btn btn-sm btn-danger"><X size={13} />Quitar</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}

/** En la lista: enlaces a los comprobantes, si la reserva tiene. */
function VerComprobante({ r }: { r: Pick<Reserva, 'id' | 'comprobantes' | 'comprobante_path'> }) {
  const n = r.comprobantes?.length ?? (r.comprobante_path ? 1 : 0)
  if (!n) return null
  return (
    <div className="mt-1 flex flex-wrap items-center justify-end gap-x-2 gap-y-0.5 text-xs md:justify-start">
      {Array.from({ length: n }, (_, i) => (
        <a key={i} href={`/comprobante/${r.id}?n=${i}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-rs-lime underline-offset-2 hover:underline"><Paperclip size={11} />{n > 1 ? `Comprobante ${i + 1}` : 'Comprobante'}</a>
      ))}
    </div>
  )
}

/** Vista previa del comprobante de «reserva confirmada» (imagen con la marca del negocio) para copiarla o descargarla y mandársela al cliente. */
function VistaComprobante({ r }: { r: Reserva }) {
  const toast = useToast()
  const [estado, setEstado] = useState<'cargando' | 'lista' | 'error'>('cargando')
  const [copiando, setCopiando] = useState(false)
  const url = `/reserva-imagen/${r.id}`
  const copiar = async () => {
    setCopiando(true)
    try {
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) throw new Error('sin soporte')
      // Safari pide que el portapapeles reciba la promesa; los demás aceptan igual la imagen ya lista
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': fetch(url, { cache: 'no-store' }).then((x) => { if (!x.ok) throw new Error('fallo'); return x.blob() }) })])
      toast({ texto: 'Imagen copiada: pegala en el chat del cliente' })
    } catch { toast({ tipo: 'error', texto: 'No se pudo copiar la imagen desde este navegador. Usá «Descargar».' }) }
    finally { setCopiando(false) }
  }
  return (
    <div className="space-y-3">
      <div className="flex min-h-64 items-center justify-center rounded-lg border border-rs-border bg-rs-raised/40 p-2">
        {estado === 'cargando' && <Spinner />}
        {estado === 'error' && <p className="p-6 text-center text-sm text-rs-danger">No se pudo generar el comprobante. Revisá que la reserva siga confirmada.</p>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={`Comprobante de la reserva #${numeroVisible(r)}`} onLoad={() => setEstado('lista')} onError={() => setEstado('error')} className={'max-h-[65vh] w-auto max-w-full rounded-md ' + (estado === 'lista' ? '' : 'hidden')} />
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => void copiar()} disabled={estado !== 'lista' || copiando} className="btn"><Copy size={14} />Copiar imagen</button>
        <a href={`${url}?descargar=1`} download aria-disabled={estado !== 'lista'} className={'btn btn-primary ' + (estado !== 'lista' ? 'pointer-events-none opacity-50' : '')}><Download size={14} />Descargar</a>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Aviso en vivo de aforo dentro del formulario
// ---------------------------------------------------------------------------
function HintAforo({ detalle, alerta }: { detalle: ChequeoAforo[]; alerta: number }) {
  if (!detalle.length) return null
  return (
    <ul className="col-span-2 flex animate-fade-in flex-wrap gap-2 sm:col-span-6" aria-label="Aforo">
      {detalle.map((c, i) => {
        const pct = c.maximo ? c.despues / c.maximo : 0
        const cls = c.excede ? 'border-rs-danger/50 bg-rs-danger/10 text-rs-danger' : pct >= alerta / 100 ? 'border-rs-warn/50 bg-rs-warn/10 text-rs-warn' : 'border-rs-ok/40 bg-rs-ok/10 text-rs-ok'
        return (
          <li key={i} className={'rounded-full border px-3 py-1 text-xs transition-colors ' + cls}>
            <span className="font-semibold">{c.etiqueta}</span> · {c.usado}/{c.maximo} → con esta reserva {c.despues}{c.excede ? ' (supera el aforo)' : ''}
          </li>
        )
      })}
    </ul>
  )
}

function ReservaForm({ reserva, fechaDefault, onDone, op }: { reserva?: Reserva; fechaDefault?: string; onDone: () => void; op: OpcionesSede }) {
  const toast = useToast()
  const { state, pending, formProps } = useAccionFormulario(guardarReserva)
  const formRef = formProps.ref
  const [procesando, setProcesando] = useState(false)   // se está achicando la foto del comprobante

  const [sedeElegida, setSedeElegida] = useState<string>(reserva?.sucursal_id ?? op.sedeDefault ?? (op.sedes.length === 1 ? op.sedes[0].id : ''))
  const [fecha, setFecha] = useState(reserva ? reserva.fecha ?? '' : fechaDefault ?? '')
  const [horaLibre, setHora] = useState(reserva?.hora?.slice(0, 5) ?? '')
  // negocios sin horarios: se elige el turno; la hora que se guarda es la del turno (o la que ya tenía la reserva si no cambia de turno)
  const [turnoInicial] = useState(() => {
    const t = op.porTurno && reserva ? turnoDe(op.porTurno, reserva) : null
    return op.porTurno?.some((x) => x.nombre === t) ? t! : ''
  })
  const [turno, setTurno] = useState(turnoInicial)
  const hora = !op.porTurno ? horaLibre
    : !turno ? ''
    : turno === turnoInicial && reserva?.hora ? reserva.hora.slice(0, 5)
    : op.porTurno.find((t) => t.nombre === turno)?.hora ?? ''
  const [personas, setPersonas] = useState(String(reserva?.cantidad_personas ?? 2))
  const [ubic, setUbic] = useState(reserva?.ubicacion ?? '')
  const [detalle, setDetalle] = useState<ChequeoAforo[]>([])
  const [mesas, setMesas] = useState<string[]>([])   // mesas elegidas en el plano
  const [mesasIniciales, setMesasIniciales] = useState<string[]>([])   // las que ya tenía la reserva (al editar)
  useEffect(() => { if (reserva?.id && op.conPlano) void mesasDeReserva(reserva.id).then((ids) => { setMesasIniciales(ids); setMesas(ids) }) }, [reserva?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const mesasCambiaron = [...mesas].sort().join() !== [...mesasIniciales].sort().join()

  // las ubicaciones de la sede elegida + las que valen para todas las sedes
  // tipos: los de siempre + los que ya existen en los datos (y el de la reserva que se edita)
  const tiposForm = [...new Set([...(op.tiposActivos.length ? op.tiposActivos : TIPOS_RESERVA.map((t) => t.value as string)), ...(reserva?.tipo_reserva ? [reserva.tipo_reserva] : [])])]
  const ubicacionesSede = [...new Set(op.ubicaciones.filter((u) => !u.sucursal_id || u.sucursal_id === sedeElegida).map((u) => u.nombre))]
  useEffect(() => { if (ubic && !ubicacionesSede.includes(ubic)) setUbic('') }, [sedeElegida]) // eslint-disable-line react-hooks/exhaustive-deps
  // en los negocios que trabajan por turnos, el turno es obligatorio en una reserva nueva (y en una que ya lo tenía)
  const turnoObligatorio = !!op.porTurno && (!reserva || !!reserva.hora)

  // cada cambio de datos relevantes: se consulta el aforo para avisar en el formulario (con pausa para no consultar en cada tecla); nunca impide guardar
  useEffect(() => {
    const n = Number(personas)
    if (!fecha || !(n > 0)) { setDetalle([]); return }
    let vigente = true
    const t = setTimeout(async () => {
      const r = await consultarAforo({ sucursal_id: sedeElegida || null, ubicacion: ubic || null, fecha, hora: hora || null, personas: n, excluirId: reserva?.id })
      if (vigente) setDetalle(r.detalle ?? [])
    }, 350)
    return () => { vigente = false; clearTimeout(t) }
  }, [sedeElegida, ubic, fecha, hora, personas, reserva?.id])

  useEffect(() => {
    if (state?.ok) { toast({ texto: reserva ? `Reserva #${numeroVisible(reserva)} actualizada` : 'Reserva creada' }); if (state.nota) toast({ tipo: 'info', texto: state.nota, ms: 9000 }); onDone() }
  }, [state]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <form {...formProps} className="grid grid-cols-2 gap-2.5 sm:grid-cols-6 sm:gap-3">
      {reserva && <input type="hidden" name="id" value={reserva.id} />}
      <div className="col-span-2 sm:col-span-4">
        <NombreApellidoInput id="cliente_nombre" name="cliente_nombre" defaultValue={reserva?.cliente_nombre ?? ''} labelNombre="Nombre del titular" nombreRequerido />
      </div>
      <div className="col-span-2 sm:col-span-2">
        <TelefonoInput name="cliente_telefono" label="Teléfono (WhatsApp)" defaultValue={reserva?.cliente_telefono ?? ''} />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="fecha">Fecha</label>
        <FechaInput id="fecha" name="fecha" value={fecha} onChange={setFecha} />
      </div>
      {op.porTurno ? (
        <div className="sm:col-span-2">
          <label className="label" htmlFor="turno">Turno{turnoObligatorio ? ' *' : ''}</label>
          <input type="hidden" name="hora" value={hora} />
          <select id="turno" value={turno} onChange={(e) => setTurno(e.target.value)} className="input w-full" required={turnoObligatorio}>
            <option value="" disabled={turnoObligatorio}>{turnoObligatorio ? 'Elegí…' : 'Sin definir'}</option>
            {op.porTurno.map((t) => <option key={t.nombre} value={t.nombre}>{t.nombre}</option>)}
          </select>
        </div>
      ) : (
        <div className="sm:col-span-2">
          <label className="label" htmlFor="hora">Hora</label>
          <HoraInput id="hora" name="hora" value={horaLibre} onChange={setHora} />
        </div>
      )}
      <div className="sm:col-span-2">
        <label className="label" htmlFor="cantidad_personas">Personas *</label>
        <CantidadInput id="cantidad_personas" name="cantidad_personas" value={personas} onChange={setPersonas} />
      </div>
      {op.sedes.length > 0 && (
        <div className="sm:col-span-2">
          <label className="label" htmlFor="sucursal_id">Sede *</label>
          <select id="sucursal_id" name="sucursal_id" value={sedeElegida} onChange={(e) => setSedeElegida(e.target.value)} className="input w-full" required>
            <option value="" disabled>Elegí…</option>
            {op.sedes.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select>
        </div>
      )}
      {ubicacionesSede.length > 0 && (
        <div className="sm:col-span-2">
          <label className="label" htmlFor="ubicacion">Ubicación</label>
          <select id="ubicacion" name="ubicacion" value={ubic} onChange={(e) => setUbic(e.target.value)} className="input w-full">
            <option value="">Sin definir</option>
            {ubicacionesSede.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </div>
      )}
      <div className="sm:col-span-2">
        <label className="label" htmlFor="tipo_reserva">Tipo</label>
        <select id="tipo_reserva" name="tipo_reserva" defaultValue={reserva?.tipo_reserva ?? 'comun'} className="input w-full">
          {tiposForm.map((t) => <option key={t} value={t}>{labelTipo(t, op.tiposEtiquetas)}</option>)}
        </select>
      </div>
      {op.rrpp && (
        <div className="sm:col-span-2">
          <label className="label" htmlFor="rrpp">RRPP</label>
          <select id="rrpp" name="rrpp" defaultValue={reserva ? reserva.rrpp ?? '' : op.rrppDefecto ?? ''} className="input w-full">
            <option value="">Sin RRPP</option>
            {[...new Set([...op.rrpp, ...(reserva?.rrpp ? [reserva.rrpp] : [])])].map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </div>
      )}
      <HintAforo detalle={detalle} alerta={op.alertaAforo} />
      {op.conPlano && (
        <>
          <input type="hidden" name="mesas" value={JSON.stringify(mesas)} />
          {reserva && <input type="hidden" name="mesas_cambiaron" value={mesasCambiaron ? '1' : ''} />}
          <PlanoElegir fecha={fecha} hora={hora} personas={Number(personas)} sede={sedeElegida} ubicacion={ubic} value={mesas} onChange={setMesas} excluirReserva={reserva?.id} />
        </>
      )}
      <div className="sm:col-span-2">
        <label className="label" htmlFor="cumpleanos_dia">Cumpleaños (día / mes)</label>
        <div className="flex gap-2">
          <input id="cumpleanos_dia" name="cumpleanos_dia" type="number" min={1} max={31} placeholder="Día" aria-label="Cumpleaños: día" defaultValue={reserva?.cumpleanos_dia ?? ''} className="input w-full" />
          <input id="cumpleanos_mes" name="cumpleanos_mes" type="number" min={1} max={12} placeholder="Mes" aria-label="Cumpleaños: mes" defaultValue={reserva?.cumpleanos_mes ?? ''} className="input w-full" />
        </div>
      </div>
      <CampoSena reserva={reserva} onOcupado={setProcesando} />
      <div className="col-span-2 sm:col-span-6">
        <label className="label" htmlFor="observaciones">Observaciones</label>
        <textarea id="observaciones" name="observaciones" rows={2} defaultValue={reserva?.observaciones ?? ''} className="input w-full" />
      </div>
      {state && !state.ok && (
        <div role="alert" className="col-span-2 animate-fade-in sm:col-span-6 rounded-rs border border-rs-danger/40 bg-rs-danger/10 px-3 py-2 text-sm text-rs-danger">
          <p>{state.error}</p>
        </div>
      )}
      <div className="sticky bottom-0 z-10 col-span-2 -mx-1 -mb-1 mt-1 flex justify-end gap-2 border-t border-rs-border/60 bg-rs-card px-1 pb-1 pt-2.5 sm:col-span-6">
        <button type="button" onClick={onDone} className="btn">Cancelar</button>
        <button type="submit" disabled={pending || procesando} className="btn btn-primary">{pending && <Spinner />}{pending ? 'Guardando…' : reserva ? 'Guardar cambios' : 'Crear reserva'}</button>
      </div>
    </form>
  )
}

export function NuevaReservaBtn({ fechaDefault, op }: { fechaDefault?: string; op: OpcionesSede }) {
  const [abierto, setAbierto] = useState(false)

  // atajo de teclado: "N" abre una reserva nueva (si no se está escribiendo en un campo)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey) return
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      e.preventDefault(); setAbierto(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      <button onClick={() => setAbierto(true)} className="btn btn-primary" title="Atajo: N"><Plus size={16} /> Nueva Reserva<kbd className="ml-1 hidden rounded bg-black/15 px-1.5 text-[10px] font-semibold sm:inline">N</kbd></button>
      {abierto && (
        <Modal titulo="Nueva reserva" onClose={() => setAbierto(false)} ancho="max-w-3xl" scrollInterno cierraConFondo={false}>
          <ReservaForm fechaDefault={fechaDefault} onDone={() => setAbierto(false)} op={op} />
        </Modal>
      )}
    </>
  )
}

/** Elegir qué columnas se ven en la tabla (el número, el cliente, el estado y las acciones son fijas). Se recuerda en una cookie. */
function SelectorColumnas({ activas, onChange, hayUbicacion, haySede, hayRrpp, porTurno }: { activas: ColumnaClave[]; onChange: (c: ColumnaClave[]) => void; hayUbicacion: boolean; haySede: boolean; hayRrpp: boolean; porTurno: boolean }) {
  const [abierto, setAbierto] = useState(false)
  const disponibles = COLUMNAS_OPCIONALES.filter((c) => (c.clave !== 'ubicacion' || hayUbicacion) && (c.clave !== 'sede' || haySede) && (c.clave !== 'rrpp' || hayRrpp))
  const alternar = (c: ColumnaClave) => {
    const nuevas = activas.includes(c) ? activas.filter((x) => x !== c) : COLUMNAS_OPCIONALES.map((x) => x.clave).filter((x) => x === c || activas.includes(x))
    onChange(nuevas)
    document.cookie = `${COLUMNAS_COOKIE}=${nuevas.join(',')}; path=/; max-age=31536000; samesite=lax`
  }
  return (
    <div className="relative">
      <button type="button" onClick={() => setAbierto((a) => !a)} aria-expanded={abierto} className="btn btn-sm"><Columns3 size={14} />Columnas</button>
      {abierto && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setAbierto(false)} aria-hidden />
          <div role="dialog" aria-label="Columnas de la tabla" className="absolute right-0 top-9 z-40 w-64 rounded-rs-lg border border-rs-control bg-rs-header p-3 shadow-2xl shadow-black/60">
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-rs-muted">Columnas que se ven</p>
            <p className="mb-2 text-xs text-rs-muted">Siempre se ven el número, el cliente, el estado y las acciones.</p>
            <ul className="space-y-1">{disponibles.map((c) => <li key={c.clave}><label className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-rs-raised"><input type="checkbox" checked={activas.includes(c.clave)} onChange={() => alternar(c.clave)} className="h-4 w-4 accent-[#c8e62b]" />{porTurno && c.clave === 'hora' ? 'Turno' : c.etiqueta}</label></li>)}</ul>
            <button type="button" onClick={() => { onChange(COLUMNAS_DEFECTO); document.cookie = `${COLUMNAS_COOKIE}=; path=/; max-age=0` }} className="mt-2 text-xs text-rs-muted underline-offset-2 hover:text-rs-lime hover:underline">Volver a las de siempre</button>
          </div>
        </>
      )}
    </div>
  )
}

export function ReservasTabla({ reservas, puedeEscribir, vacio = 'No se encontraron reservas.', op, asistencia = false, registro, mesas = {}, columnas = COLUMNAS_DEFECTO, orden }: { reservas: Reserva[]; puedeEscribir: boolean; vacio?: string; asistencia?: boolean; registro?: { conMesa: boolean }; mesas?: Record<string, string>; op: OpcionesSede; columnas?: ColumnaClave[]; orden?: OrdenTabla }) {
  const zona = useZona()
  const fh = useFormatoHora()
  const toast = useToast()
  const confirmar = useConfirm()
  const [cols, setCols] = useState<ColumnaClave[]>(columnas)
  const ver = (c: ColumnaClave) => cols.includes(c)
  const [editando, setEditando] = useState<Reserva | null>(null)
  const [comprobanteDe, setComprobanteDe] = useState<Reserva | null>(null)   // vista previa del comprobante de reserva confirmada
  const [cambio, setCambio] = useState<{ r: Reserva; estado: EstadoReserva } | null>(null)
  const [anotando, setAnotando] = useState<Reserva | null>(null)
  const [pending, start] = useTransition()
  const [ocupada, setOcupada] = useState<string | null>(null)
  const mostrarSede = Object.keys(op.nombresSede).length > 0
  const mostrarUbicacion = op.ubicaciones.length > 0 || reservas.some((r) => r.ubicacion)
  const mostrarRrpp = !!op.rrpp

  const correr = (id: string, fn: () => Promise<ActionResult>, ok?: (res: ActionResult) => void) =>
    start(async () => {
      setOcupada(id)
      const r = await fn()
      setOcupada(null)
      r.ok ? ok?.(r) : toast({ tipo: 'error', texto: r.error ?? 'Ocurrió un error' })
    })

  const cambiarEstado = (r: Reserva, estado: EstadoReserva, d: Partial<DatosCambio> = {}) =>
    correr(r.id, () => cambiarEstadoReserva(r.id, estado, d.motivo, d.monto, d.notificar), (res) => {
      toast({
        texto: `Reserva #${numeroVisible(r)}: ${labelEstado(estado).toLowerCase()}${estado === 'pendiente_pago' && d.monto ? ` · ${formatoMonto(d.monto)}` : ''}${res.aviso === 'enviado' ? ' · cliente avisado' : ''}`,
        accion: { label: 'Deshacer', onClick: () => { void restaurarEstadoReserva(r.id, r.estado, r.monto_sena) } },
      })
      if (res.aviso === 'fallo') toast({ tipo: 'error', texto: `El estado se cambió, pero no se pudo avisar al cliente de la reserva #${numeroVisible(r)}.` })
      if (res.aviso === 'no_disponible') toast({ tipo: 'info', texto: 'El estado se cambió. Este negocio no tiene el aviso por WhatsApp habilitado para este estado.' })
    })

  // Confirmada, pendiente de pago, no-show y cancelada abren un diálogo cuando hay algo que pedir (monto, motivo)
  // o algo que elegir (avisar o no al cliente). Nueva y revisar pago cambian directo.
  // el aviso se rige por la configuración de la sede de la reserva (si tiene la suya) y si no por la del negocio
  const avisoDe = (r: Reserva) => (r.sucursal_id && op.aviso.porSede[r.sucursal_id]) || op.aviso
  const puedeAvisar = (r: Reserva, estado: EstadoReserva) => avisoDe(r).disponible && !!r.cliente_telefono && esEstadoAviso(estado) && avisoDe(r).estados.includes(estado)
  const pedirCambio = (r: Reserva, estado: EstadoReserva) => {
    if (estado === 'pendiente_pago' || estado === 'cancelada' || puedeAvisar(r, estado)) setCambio({ r, estado })
    else cambiarEstado(r, estado)
  }

  const eliminar = async (r: Reserva) => {
    if (!(await confirmar({ titulo: `¿Eliminar la reserva #${numeroVisible(r)}?`, texto: `${r.cliente_nombre} · ${fechaCorta(r.fecha)} · ${r.cantidad_personas} ${r.cantidad_personas === 1 ? 'persona' : 'personas'}. Desaparece de la lista; si te arrepentís, podés tocar «Deshacer» apenas la eliminás.`, confirmar: 'Eliminar', peligro: true }))) return
    correr(r.id, () => eliminarReserva(r.id), () =>
      toast({ texto: `Reserva #${numeroVisible(r)} eliminada`, accion: { label: 'Deshacer', onClick: () => { void restaurarReserva(r.id) } } }))
  }

  const llego = (r: Reserva) => correr(r.id, () => marcarLlego(r.id, !r.asistio_en), () => toast({ texto: r.asistio_en ? `Reserva #${numeroVisible(r)}: se quitó “Llegó”` : `Reserva #${numeroVisible(r)}: llegó` }))

  const anotar = (r: Reserva, personas: number | null, mesa?: string) => {
    setAnotando(null)
    correr(r.id, () => guardarAsistencia(r.id, personas, mesa), () => toast({ texto: `Reserva #${numeroVisible(r)}: ${personas ? `vinieron ${personas}` : 'asistencia actualizada'}` }))
  }
  // mesa anotada a mano (módulo Asistencia); si usa el plano, se muestran las mesas asignadas
  const mesaAnotada = (r: Reserva) => (registro && !mesas[r.id] && r.mesa_anotada ? r.mesa_anotada : null)

  const resolverSena = (r: Reserva) => correr(r.id, () => resolverAvisoSena(r.id), () => toast({ texto: `Reserva #${numeroVisible(r)}: aviso de seña marcado como resuelto` }))

  const acciones = (r: Reserva) => (
    <div className="flex justify-end gap-1.5">
      {registro && r.estado !== 'cancelada' && r.estado !== 'no_show' && <button disabled={pending} onClick={() => setAnotando(r)} title={r.asistencia_personas ? `Vinieron ${r.asistencia_personas} (tocá para cambiarlo)` : 'Anotar asistencia y mesa'} className={'btn btn-sm whitespace-nowrap ' + (r.asistencia_personas ? 'border-rs-ok/50 bg-rs-ok/10 text-rs-ok' : '')}><UserCheck size={14} />{r.asistencia_personas ? `Vinieron ${r.asistencia_personas}` : 'Asistencia'}</button>}
      {!registro && asistencia && r.estado === 'confirmada' && <button disabled={pending} onClick={() => llego(r)} title={r.asistio_en ? 'Llegó (tocá para quitarlo)' : 'Marcar que llegó'} aria-pressed={!!r.asistio_en} className={'btn btn-sm ' + (r.asistio_en ? 'border-rs-ok/50 bg-rs-ok/10 text-rs-ok' : '')}><UserCheck size={14} />{r.asistio_en ? 'Llegó' : 'Llegó'}</button>}
      {r.estado !== 'confirmada' && <button disabled={pending} onClick={() => pedirCambio(r, 'confirmada')} title="Confirmar" aria-label="Confirmar" className="btn btn-sm text-rs-ok hover:bg-rs-ok/10"><Check size={14} /></button>}
      {r.estado !== 'cancelada' && <button disabled={pending} onClick={() => pedirCambio(r, 'cancelada')} title="Cancelar" aria-label="Cancelar" className="btn btn-sm btn-danger"><X size={14} /></button>}
      <MenuEstado actual={r.estado} deshabilitado={pending} onElegir={(e) => pedirCambio(r, e)} />
      {r.es_manual && r.estado === 'confirmada' && <button onClick={() => setComprobanteDe(r)} title="Comprobante de reserva confirmada (imagen)" aria-label="Comprobante de reserva confirmada" className="btn btn-sm"><ImageIcon size={14} /></button>}
      <button onClick={() => setEditando(r)} title="Editar" aria-label="Editar" className="btn btn-sm"><Pencil size={14} /></button>
      <button disabled={pending} onClick={() => eliminar(r)} title="Eliminar" aria-label="Eliminar" className="btn btn-sm btn-danger"><Trash2 size={14} /></button>
    </div>
  )

  const Th = ({ campo, primero, children }: { campo: string; primero?: 'asc' | 'desc'; children: React.ReactNode }) => orden
    ? <ThOrden ruta={orden.ruta} params={orden.params} campo={campo} orden={orden.actual} primero={primero}>{children}</ThOrden>
    : <th className="th">{children}</th>

  const nota = (r: Reserva) => (r.estado === 'cancelada' && r.motivo_cancelacion ? `Motivo: ${r.motivo_cancelacion}` : r.observaciones)

  if (reservas.length === 0) {
    return (
      <div className="card">
        <EstadoVacio icono={<CalendarPlus size={26} />} titulo={vacio} texto="Cuando se cargue una reserva (a mano o por el bot) aparece acá.">
          {puedeEscribir && <p className="text-xs text-rs-muted">Tip: apretá <kbd className="rounded bg-rs-raised px-1.5 py-0.5 font-semibold text-rs-text">N</kbd> para crear una.</p>}
        </EstadoVacio>
      </div>
    )
  }

  return (
    <>
      {/* Escritorio: tabla */}
      <div className="hidden justify-end md:flex"><SelectorColumnas activas={cols} onChange={setCols} hayUbicacion={mostrarUbicacion} haySede={mostrarSede} hayRrpp={mostrarRrpp} porTurno={!!op.porTurno} /></div>
      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full">
          <thead className="sticky top-0 border-b border-rs-border bg-rs-card">
            <tr>
              <th className="th">#</th><Th campo="nombre">Nombre</Th>{ver('telefono') && <Th campo="telefono">Tel</Th>}{mostrarSede && ver('sede') && <th className="th">Sede</th>}{ver('fecha') && <Th campo="fecha">Fecha</Th>}{ver('hora') && <Th campo="hora">{op.porTurno ? 'Turno' : 'Hora'}</Th>}
              {ver('personas') && <Th campo="personas" primero="desc">Personas</Th>}{ver('tipo') && <Th campo="tipo">Tipo</Th>}{mostrarUbicacion && ver('ubicacion') && <Th campo="ubicacion">Ubicación</Th>}{mostrarRrpp && ver('rrpp') && <th className="th">RRPP</th>}{ver('observaciones') && <th className="th">Observaciones</th>}<th className="th">Estado</th>{ver('alta') && <Th campo="alta" primero="desc">Alta</Th>}
              {puedeEscribir && <th className="th text-right">Acciones</th>}
            </tr>
          </thead>
          <tbody>
            {reservas.map((r, i) => (
              <tr key={r.id} className={'reveal group border-b border-rs-border/60 transition-colors last:border-0 hover:bg-rs-raised/50 ' + (ocupada === r.id ? 'opacity-60' : '')} style={{ ['--i' as string]: Math.min(i, 12) }}>
                <td className="td font-semibold text-rs-lime">#{numeroVisible(r)}</td>
                <td className="td"><span className="font-medium">{r.cliente_nombre ?? '—'}</span>{r.es_manual && <MarcaManual />}<DatosPromo r={r} />{!ver('observaciones') && nota(r) && <span className="mt-0.5 flex max-w-[260px] items-center gap-1 truncate text-[11px] italic leading-tight text-rs-muted/70" title={nota(r) ?? ''}><MessageSquareText size={10} className="shrink-0" /><span className="truncate">{nota(r)}</span></span>}</td>
                {ver('telefono') && <td className="td text-rs-muted"><TelefonoWA tel={r.cliente_telefono} /></td>}
                {mostrarSede && ver('sede') && <td className="td text-rs-muted">{r.sucursal_id ? op.nombresSede[r.sucursal_id] ?? '—' : '—'}</td>}
                {ver('fecha') && <td className="td">{fechaCorta(r.fecha)}</td>}
                {ver('hora') && <td className="td">{op.porTurno ? r.turno ?? '—' : horaCorta(r.hora, fh)}</td>}
                {ver('personas') && <td className="td">{r.cantidad_personas ?? '—'}{mesas[r.id] && <a href={`/mesas?fecha=${r.fecha ?? ''}`} className="ml-2 whitespace-nowrap rounded-full bg-rs-lav/15 px-2 py-0.5 text-xs font-semibold text-rs-lav" title="Ver en el plano del salón">Mesa {mesas[r.id]}</a>}{mesaAnotada(r) && <span className="ml-2 whitespace-nowrap rounded-full bg-rs-lav/15 px-2 py-0.5 text-xs font-semibold text-rs-lav">Mesa {mesaAnotada(r)}</span>}</td>}
                {ver('tipo') && <td className="td text-rs-muted">{labelTipo(r.tipo_reserva, op.tiposEtiquetas)}</td>}
                {mostrarUbicacion && ver('ubicacion') && <td className="td text-rs-muted">{r.ubicacion ?? '—'}</td>}
                {mostrarRrpp && ver('rrpp') && <td className="td text-rs-muted">{r.rrpp ?? '—'}</td>}
                {ver('observaciones') && <td className="td max-w-[200px] truncate text-rs-muted" title={nota(r) ?? ''}>{nota(r) ?? '—'}</td>}
                <td className="td"><EstadoBadge estado={r.estado} />{r.monto_sena ? <div className="mt-1 text-xs tabular-nums text-rs-muted">{r.estado === 'pendiente_pago' ? 'A pagar' : 'Seña'} {formatoMonto(r.monto_sena)}</div> : null}<VerComprobante r={r} /><MarcaSenaPagada r={r} onResolver={puedeEscribir ? () => resolverSena(r) : undefined} ocupado={pending} /></td>
                {ver('alta') && <td className="td whitespace-nowrap text-xs text-rs-muted">{fechaHoraLarga(r.creado_en, zona)}</td>}
                {puedeEscribir && <td className="td">{acciones(r)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Celular: tarjetas */}
      <ul className="space-y-3 md:hidden">
        {reservas.map((r, i) => (
          <li key={r.id} className={'reveal card p-4 transition-opacity ' + (ocupada === r.id ? 'opacity-60' : '')} style={{ ['--i' as string]: Math.min(i, 8) }}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold"><span className="text-rs-lime">#{numeroVisible(r)}</span> {r.cliente_nombre ?? '—'}{r.es_manual && <MarcaManual />}</p>
                <p className="mt-0.5 text-sm text-rs-muted">{fechaCorta(r.fecha)} · {op.porTurno ? r.turno ?? 'sin turno' : horaCorta(r.hora, fh)}</p>
                <p className="text-[11px] text-rs-muted/70">Alta {fechaHoraLarga(r.creado_en, zona)}</p>
              </div>
              <div className="text-right"><EstadoBadge estado={r.estado} />{r.monto_sena ? <div className="mt-1 text-xs tabular-nums text-rs-muted">{r.estado === 'pendiente_pago' ? 'A pagar' : 'Seña'} {formatoMonto(r.monto_sena)}</div> : null}<VerComprobante r={r} /><MarcaSenaPagada r={r} onResolver={puedeEscribir ? () => resolverSena(r) : undefined} ocupado={pending} /></div>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-rs-muted">
              <span className="inline-flex items-center gap-1.5"><Users size={13} />{r.cantidad_personas ?? '—'} personas</span>
              {r.cliente_telefono && <TelefonoWA tel={r.cliente_telefono} />}
              {mostrarSede && r.sucursal_id && <span className="inline-flex items-center gap-1.5"><MapPin size={13} />{op.nombresSede[r.sucursal_id] ?? '—'}{r.ubicacion ? ` · ${r.ubicacion}` : ''}</span>}
              {(!mostrarSede || !r.sucursal_id) && r.ubicacion && <span className="inline-flex items-center gap-1.5"><MapPin size={13} />{r.ubicacion}</span>}
              <span>{labelTipo(r.tipo_reserva, op.tiposEtiquetas)}</span>
              {mostrarRrpp && r.rrpp && <span>RRPP: {r.rrpp}</span>}
              {(r.opcion?.nombre || r.campana) && <span className="basis-full"><DatosPromo r={r} /></span>}
              {mesas[r.id] && <a href={`/mesas?fecha=${r.fecha ?? ''}`} className="font-semibold text-rs-lav">Mesa {mesas[r.id]}</a>}
              {mesaAnotada(r) && <span className="font-semibold text-rs-lav">Mesa {mesaAnotada(r)}</span>}
            </div>
            {nota(r) && <p className="mt-2 flex items-start gap-1 text-xs italic text-rs-muted/70"><MessageSquareText size={11} className="mt-0.5 shrink-0" />{nota(r)}</p>}
            {puedeEscribir && <div className="mt-3 border-t border-rs-border/60 pt-3">{acciones(r)}</div>}
          </li>
        ))}
      </ul>

      {comprobanteDe && (
        <Modal titulo={`Comprobante · reserva #${numeroVisible(comprobanteDe)}`} onClose={() => setComprobanteDe(null)} ancho="max-w-xl">
          <VistaComprobante r={comprobanteDe} />
        </Modal>
      )}
      {editando && (
        <Modal titulo={`Editar reserva #${numeroVisible(editando)}`} onClose={() => setEditando(null)} ancho="max-w-3xl" scrollInterno cierraConFondo={false}>
          <AvisoSenaPagada r={editando} ocupado={pending} onResolver={puedeEscribir ? () => { const x = editando; setEditando(null); resolverSena(x) } : undefined} />
          <ReservaForm reserva={editando} onDone={() => setEditando(null)} op={op} />
        </Modal>
      )}
      {anotando && registro && <DialogoAsistencia r={anotando} conMesa={registro.conMesa} hoy={hoyEn(zona)} ocupado={pending} onClose={() => setAnotando(null)} onGuardar={(p, m) => anotar(anotando, p, m)} />}
      {cambio && (
        <DialogoCambioEstado
          r={cambio.r} estado={cambio.estado} aviso={avisoDe(cambio.r)} ocupado={pending}
          onClose={() => setCambio(null)}
          onConfirmar={(d) => { const c = cambio; setCambio(null); cambiarEstado(c.r, c.estado, d) }}
        />
      )}
    </>
  )
}
