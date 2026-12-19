'use client'

import type { CfgSitio } from '@/lib/cfg-sitio'
import { sinTildes } from '@/lib/validar'
import { fechaLarga, horaFmt, type FormatoHora } from '@/lib/fechas'
import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { flushSync } from 'react-dom'
import { Check, Clock, MessageCircle, Minus, Plus, Users } from 'lucide-react'
import { CajaMesa, Derecho } from '@/components/mesa-sillas'
import { FechaInput } from '@/components/inputs'
import PlanoZoom from '@/components/plano-zoom'
import { unirNombre } from '@/lib/nombres'
import { PLANTILLA_WA_DEFECTO, renderPlantillaWA } from '@/lib/reservas-config'
import { MapPin } from 'lucide-react'
import { avisoCapacidadMinima } from '@/lib/capacidad-minima'
import { bloqueoPorCapacidad, conBloqueos } from '@/lib/mesas'
import { HorariosAgrupados } from '@/components/horarios-agrupados'
import { descuentoPct, limpiarCampana, precioPromoEn, resumenPromoElegida, textoPrecioPromo, totalPromo } from '@/lib/promos'
import { cuandoTexto, type TurnoPublico } from '@/lib/turnos-web'
import { TarjetaShow } from '@/components/tarjeta-show'
import { showEnTurno, type ShowWeb } from '@/lib/shows'
import type { Marca } from '@/lib/marca'
import PortadaVideo from '@/components/portada-video'
import { traducir, type Variante } from '@/lib/idioma'
import { conCodigo, type CodigoError } from '@/lib/codigos-error'
import { tipoDisponibleEn } from '@/lib/tipos-disponibilidad'
import AvisoLluvia from '@/components/aviso-lluvia'
import { consultarHorarios, consultarPlano, consultarUbicacionesCompletas, crearReservaPublica, type DatosReservaWeb, type MesaWeb, type MenuGrupoWeb, type PromoWeb, type ResultadoReserva, type SalonWeb, type SedeWeb, type SlotWeb, type TipoWeb } from '@/app/reservar/[slug]/actions'
import AnotarseEspera from '@/components/espera-anotarse'

type Cfg = Props['cfg']
interface AvisoCierre { fecha: string; desde?: string; hasta?: string; motivo: string; ubicaciones?: string[] }
interface Props {
  slug: string; nombre: string; ubicaciones: { nombre: string; sucursal_id: string | null }[]; sedes: SedeWeb[]; tipos: TipoWeb[]; shows?: ShowWeb[]; cerrados: Record<string, string[]>; /** Motivos de bloqueos que el local eligió mostrar, por sede ('*' si no hay sedes). */ avisos?: Record<string, AvisoCierre[]>; porSede?: Record<string, { cfg: Partial<Cfg>; tipos: TipoWeb[] }>; /** Sedes con sitio propio: al elegirlas, el cliente pasa a esa dirección (por id de sede). */ redirecciones?: Record<string, string>; /** Solo en un sitio de una sede: las otras sedes del grupo y su sitio (el paso 1 las ofrece, con la sede actual ya elegida). */ hermanas?: { nombre: string; url: string; direccion?: string; maps_url?: string; propia?: boolean }[]; /** Paso "¿En qué sede?" en versión discreta (en vez de tarjetas). */ selectorSutil?: boolean; marca?: Marca; logoRisto?: string; tituloSitio?: string | null; subtituloSitio?: string | null
  cfg: CfgSitio; hoy: string; whatsapp: string
  /** Menús de grupo que se ofrecen (solo si cfg.menu_grupo_desde está fijado). */
  menus?: MenuGrupoWeb[]
  /** Negocio sin sedes que toma reservas sin WhatsApp (el de la sede manda cuando hay sedes). */
  sinWhatsappNegocio?: boolean
  /** Cómo se le habla al cliente según el país del negocio (voseo por defecto). */
  variante?: Variante
  /** Cómo se escriben las horas: 24 h (20:30) por defecto; en Perú, 12 h (8:30 p. m.). */
  formato?: FormatoHora
  /** Tipos que ese día no tienen ningún turno, por sede ('*' si no hay sedes) y fecha: no se ofrecen. */
  sinTurno?: Record<string, Record<string, string[]>>
  /** Módulo "Lista de espera": con horarios completos se ofrece anotarse. */
  listaEspera?: boolean
  /** Sitio del negocio de demostración (/demo): dentro del celular de la demo, el paso «Enviar por WhatsApp» se emula en el chat en vez de abrir WhatsApp. */
  demo?: boolean
}

const sumarDias = (iso: string, d: number) => new Date(new Date(iso + 'T12:00:00Z').getTime() + d * 86400000).toISOString().slice(0, 10)
const rango = (m: Pick<MesaWeb, 'capacidad' | 'capacidad_min'>) => (m.capacidad_min > 1 ? `${m.capacidad_min}–${m.capacidad}` : `${m.capacidad}`)
const MOTIVO: Record<string, string> = { completo: 'Completo', pasado: 'Ya pasó', bloqueado: 'Cerrado', fuera_de_rango: 'No disponible', corte: 'Cerrado' }


/** Tiempo máximo de espera del envío de la reserva antes de avisar al cliente que no se pudo guardar. */
const TIEMPO_MAX_ENVIO_MS = 20000
const ORIGEN_CRM = 'https://crm.ristosuite.app'
/** Tiempo máximo de espera de la lista de horarios y del plano de mesas. */
const TIEMPO_MAX_CONSULTA_MS = 15000
/** Pausa entre mostrar la pantalla final y abrir WhatsApp automáticamente. */
const ESPERA_ANTES_DE_WHATSAPP_MS = 900

/**
 * Manda la solicitud por fetch, que se puede cortar a los 20 s: una acción del servidor colgada no se puede cancelar y los reintentos quedarían en cola detrás de ella.
 * En el dominio corto (reservas.ristosuite.app) solo se reenvía la página, así que el envío va directo al CRM. Si el fetch falla por otro motivo, prueba con la acción del servidor.
 */
async function enviarSolicitud(slug: string, datos: DatosReservaWeb): Promise<ResultadoReserva | { tecnico: CodigoError }> {
  const propio = /^(localhost|127\.0\.0\.1|crm\.ristosuite\.app)$|\.vercel\.app$/.test(window.location.hostname)
  const corte = new AbortController()
  const temporizador = setTimeout(() => corte.abort(), TIEMPO_MAX_ENVIO_MS)
  let motivo: CodigoError = 1002   // causa del primer intento, por si el de respaldo tampoco funciona
  try {
    const resp = await fetch(`${propio ? '' : ORIGEN_CRM}/reservar/${slug}/enviar`, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(datos), signal: corte.signal })
    const cuerpo: unknown = await resp.json().catch(() => null)
    if (cuerpo && typeof cuerpo === 'object' && 'ok' in cuerpo) return cuerpo as ResultadoReserva   // respuesta del sitio (también los errores con su propio código)
    motivo = resp.ok ? 1004 : 1003
  } catch {
    if (corte.signal.aborted) return { tecnico: 1001 }
  } finally { clearTimeout(temporizador) }
  const r = await conLimite(crearReservaPublica(slug, datos), TIEMPO_MAX_ENVIO_MS).catch(() => 'tiempo' as const)
  return r === 'tiempo' ? { tecnico: motivo } : r
}

/** Espera la respuesta de una llamada al servidor, pero no más de `ms`: si no llega, devuelve 'tiempo'. */
async function conLimite<T>(llamada: Promise<T>, ms: number): Promise<T | 'tiempo'> {
  let t: ReturnType<typeof setTimeout> | undefined
  const espera = new Promise<'tiempo'>((resolver) => { t = setTimeout(() => resolver('tiempo'), ms) })
  try { return await Promise.race([llamada, espera]) } finally { clearTimeout(t) }
}

export default function ReservarPublico({ sinTurno = {}, menus = [], sinWhatsappNegocio = false, slug, nombre, ubicaciones: ubicacionesTodas, sedes, tipos: tiposBase, shows = [], cerrados, avisos = {}, cfg: cfgBase, porSede = {}, redirecciones = {}, hermanas = [], selectorSutil = false, hoy, whatsapp, marca, logoRisto, tituloSitio, subtituloSitio, variante = 'voseo', formato = '24', listaEspera = false, demo = false }: Props) {
  const tr = (t: string) => traducir(variante, t)
  const verHora = (h: string) => horaFmt(h, formato)
  const [fecha, setFecha] = useState(sumarDias(hoy, 1))
  const [personas, setPersonas] = useState(Math.min(Math.max(2, cfgBase.personas_min), cfgBase.personas_max))
  // Sedes: el negocio con sedes elige primero la sede y de ahí sale todo (WhatsApp, ubicaciones, plano, horarios, aforo). Con una sola sede ofrecida se elige sola.
  const conSedes = sedes.length > 0
  const [sedeId, setSedeId] = useState(sedes.length === 1 ? sedes[0].id : '')
  const sede = sedes.find((s) => s.id === sedeId) ?? null
  const listo = !conSedes || !!sede
  const conPasoSede = (conSedes && sedes.length > 1) || (sedes.length === 1 && hermanas.length > 0) || (!conSedes && hermanas.some((h) => h.propia))   // hay un paso "¿En qué sede?" antes de "¿Cuándo y cuántos?"
  // lo propio de la sede elegida (reglas, textos, tipos de reserva) pisa lo del negocio
  const cfg = useMemo<Cfg>(() => ({ ...cfgBase, ...(conSedes ? porSede[sedeId]?.cfg ?? {} : {}) }), [cfgBase, porSede, conSedes, sedeId])
  const tiposTodos = (conSedes ? porSede[sedeId]?.tipos : undefined) ?? tiposBase
  useEffect(() => { setPersonas((p) => Math.min(Math.max(p, cfg.personas_min), cfg.personas_max)) }, [cfg.personas_min, cfg.personas_max])
  const diasCerrados = useMemo(() => new Set(cerrados[conSedes ? sedeId : '*'] ?? []), [cerrados, conSedes, sedeId])
  // motivos que el local decidió mostrar: siempre los del día elegido y, además, los próximos cierres (así se entiende por qué un día aparece deshabilitado)
  const avisosCierre = useMemo(() => { let otros = 0; return (avisos[conSedes ? sedeId : '*'] ?? []).filter((a) => a.fecha === fecha || ++otros <= 5) }, [avisos, conSedes, sedeId, fecha])
  const [tipo, setTipo] = useState(tiposTodos[0]?.value ?? 'comun')
  const tipoPedido = useRef<string | null>(null)   // tipo que trae el enlace, mientras el día elegido no lo ofrezca
  const [soloTipos, setSoloTipos] = useState<string[] | null>(null)   // enlace de un show con varios tipos de reserva: se ofrecen solo esos
  const [sinElegirTipo, setSinElegirTipo] = useState(false)   // ...y no viene ninguno marcado: lo elige el cliente antes de ver los horarios
  // tipos de reserva que se ofrecen ese día (algunos son solo de ciertos días de la semana o de fechas puntuales, y los que ese día no tienen turno no van)
  const tipos = useMemo(() => {
    const sin = sinTurno[conSedes ? sedeId : '*']?.[fecha] ?? []
    return tiposTodos.filter((t) => tipoDisponibleEn(t, fecha) && !sin.includes(t.value) && (!soloTipos || soloTipos.includes(t.value)))
  }, [tiposTodos, fecha, sinTurno, conSedes, sedeId, soloTipos])
  useEffect(() => {
    // el tipo que traía el enlace se elige en cuanto haya un día que lo ofrezca
    const pedido = tipoPedido.current
    if (pedido && tipos.some((t) => t.value === pedido)) { tipoPedido.current = null; setTipo(pedido) }
    else if (tipos.length > 0 && !tipos.some((t) => t.value === tipo)) setTipo(tipos[0].value)
  }, [tipos, tipo])
  const sinTipo = sinElegirTipo && tipos.length > 1   // si ese día queda un solo tipo, no hay nada que elegir
  const ubicacionesDe = (id: string) => ubicacionesTodas.filter((u) => !conSedes || !u.sucursal_id || u.sucursal_id === id).map((u) => u.nombre)
  const ubicaciones = ubicacionesDe(sedeId)
  const puedeElegirDe = (id: string) => (conSedes ? !!sedes.find((s) => s.id === id && s.elegir_mesa && s.tiene_plano) : cfg.elegir_mesa)
  const puedeElegir = puedeElegirDe(sedeId)
  // "Cualquier ubicación disponible": el cliente no elige lugar ni mesa; la disponibilidad respeta el aforo de cada ubicación y el local le asigna una al registrar
  const ofreceCualquiera = cfg.cualquier_ubicacion && ubicaciones.length >= 2
  // Ubicación automática: ni siquiera se muestra el selector; siempre se reserva con "cualquier ubicación" y el local asigna la primera con lugar (en el orden de las ubicaciones)
  const automatica = ofreceCualquiera && cfg.ubicacion_automatica
  const ubicInicial = (id: string) => { const cf = { ...cfgBase, ...(conSedes ? porSede[id]?.cfg ?? {} : {}) }; const us = ubicacionesDe(id); return cf.cualquier_ubicacion && cf.ubicacion_automatica && us.length >= 2 ? '*' : us[0] ?? '' }
  const [ubicacion, setUbicacion] = useState(ubicInicial(sedeId))
  const cualquiera = ofreceCualquiera && ubicacion === '*'
  const etiquetaCualquiera = cfg.texto_cualquier_ubicacion?.trim() || 'Cualquier ubicación disponible'
  const ubicTexto = (u: string | null) => (u === '*' ? etiquetaCualquiera : u)
  // promos del tipo elegido (módulo "Promos de reservas"): si el tipo tiene, hay que elegir una; y el código de campaña del enlace (?c=…)
  const [opcion, setOpcion] = useState('')
  const [campana, setCampana] = useState('')
  const tipoSel = sinTipo ? undefined : tipos.find((t) => t.value === tipo)
  // precio de cada promo para el día elegido: si ese día tiene precio especial, se muestra como descuento frente al de lista
  const promos = (tipoSel?.opciones ?? []).map((p) => { const e = precioPromoEn(p, fecha); return { ...p, precio: e.precio, lista: e.lista, especial: e.especial, motivo: e.motivo, desde: e.desde, hasta: e.hasta } })
  const promoElegida = promos.find((p) => p.id === opcion) ?? null
  const textoPromo = (p: PromoWeb) => (p.precio === null ? null : `${textoPrecioPromo({ precio: p.precio, modo_precio: p.modo })}${p.modo === 'persona' ? ` · $ ${(totalPromo({ precio: p.precio, modo_precio: p.modo }, personas) ?? 0).toLocaleString('es-AR')} para ${personas}` : ''}`)
  useEffect(() => { setOpcion('') }, [tipo])
  // si el tipo tiene una sola promo, queda elegida sola; con dos o más, la persona elige
  const unicaPromo = promos.length === 1 ? promos[0].id : ''
  useEffect(() => { if (unicaPromo) setOpcion(unicaPromo) }, [tipo, unicaPromo])
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    setCampana(limpiarCampana(q.get('c')))
    turnoPedido.current = (q.get('turno') ?? '').trim().slice(0, 30) || null
    // enlace que ya trae el tipo de reserva: uno solo se marca; varios (show con más de un tipo) se ofrecen solos y no se marca ninguno
    const ts = [...new Set(q.getAll('tipo'))].filter((t) => tiposTodos.some((x) => x.value === t))
    if (ts.length === 1) { tipoPedido.current = ts[0]; setTipo(ts[0]) } else if (ts.length > 1) { setSoloTipos(ts); setSinElegirTipo(true) }
    // enlace de un show: ya trae la fecha (dentro de lo que se puede reservar) y la ubicación del show
    const f = q.get('fecha'); if (f && /^\d{4}-\d{2}-\d{2}$/.test(f) && f >= hoy && f <= sumarDias(hoy, cfgBase.dias_adelante)) setFecha(f)
    const u = q.get('ubicacion'); const hit = u ? ubicaciones.find((x) => sinTildes(x) === sinTildes(u)) : null; if (hit && !automatica) { setUbicacion(hit); ubicDeEnlace.current = true }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [slots, setSlots] = useState<SlotWeb[] | null>(null)
  const [turnos, setTurnos] = useState<TurnoPublico[]>([])
  const [cargandoSlots, setCargandoSlots] = useState(false)
  const [errorSlots, setErrorSlots] = useState<string | null>(null)
  const [hora, setHora] = useState('')
  // los shows del día elegido (cada uno dice dónde es); si el show es de ciertos turnos y el cliente ya eligió un horario de otro turno, no se le avisa
  const turnoElegido = hora ? (slots?.find((x) => x.hora === hora)?.turno ?? turnos.find((t) => t.horas.includes(hora))?.nombre ?? null) : null
  // menú de grupo: desde cierta cantidad de personas se muestran los que se ofrecen en el turno del horario elegido (por eso aparecen después del horario);
  // elegir es obligatorio solo desde menu_grupo_obligatorio_desde; si es opcional se puede marcar «pedimos de la carta» o no tocar nada
  const [menu, setMenu] = useState('')
  const menusDelTurno = menus.filter((m) => showEnTurno(m.turnos, turnoElegido))
  const pideMenu = !!hora && !!cfg.menu_grupo_desde && personas >= cfg.menu_grupo_desde && menusDelTurno.length > 0
  const menuElegido = pideMenu ? menusDelTurno.find((m) => m.id === menu) ?? null : null
  const menuObligatorio = pideMenu && !!cfg.menu_grupo_obligatorio_desde && personas >= cfg.menu_grupo_obligatorio_desde
  const pideDeCarta = pideMenu && !menuObligatorio && cfg.menu_grupo_carta && menu === 'carta'
  const elegirMenu = (v: string) => setMenu((actual) => (actual === v && !menuObligatorio ? '' : v))   // opcional: tocar de nuevo lo destilda
  const showsDelDia = useMemo(() => shows.filter((s) => s.fecha === fecha && showEnTurno(s.turnos, turnoElegido)), [shows, fecha, turnoElegido])
  const [modo, setModo] = useState<'elegir' | 'asesor' | null>(puedeElegir ? null : 'asesor')
  const [plano, setPlano] = useState<{ salones: SalonWeb[]; mesas: MesaWeb[] } | null>(null)
  const [cargandoPlano, setCargandoPlano] = useState(false)
  const [errorPlano, setErrorPlano] = useState<string | null>(null)
  const [salonId, setSalonId] = useState('')
  const [sel, setSel] = useState<string[]>([])
  const [aviso, setAviso] = useState<string | null>(null)
  const [form, setForm] = useState({ nombre: '', apellido: '', telefono: '', cumple_dia: '', cumple_mes: '', cumple_anio: '', observaciones: '', web: '' })
  const sinWA = sede ? !!sede.sin_whatsapp : sinWhatsappNegocio   // la sede (o, sin sedes, el negocio) toma reservas sin WhatsApp: se pide el teléfono, la reserva queda registrada (sujeta a confirmación) y no se redirige a ningún lado
  const [error, setError] = useState<string | null>(null)
  const [resultado, setResultado] = useState<Extract<ResultadoReserva, { ok: true }> | null>(null)
  const [, start] = useTransition()
  // Estado propio del botón: la transición de React sigue "pendiente" mientras la llamada al servidor no responde, y el botón quedaría bloqueado.
  const [enviando, setEnviando] = useState(false)
  const [noAbrioWA, setNoAbrioWA] = useState(false)
  const [redirigiendo, setRedirigiendo] = useState('')   // nombre de la sede cuyo sitio propio se está abriendo
  const refDatos = useRef<HTMLDivElement>(null)
  const ubicDeEnlace = useRef(false)   // la ubicación la trae el enlace de un show: no se cambia sola aunque esté completa
  const [completas, setCompletas] = useState<string[]>([])   // ubicaciones sin lugar ese día (se muestran tachadas)
  const turnoPedido = useRef<string | null>(null)   // turno que trae el enlace de un show: se elige el primer horario libre de ese turno en la primera búsqueda

  const elegirSede = (id: string) => {
    // Una sede con sitio propio (otra marca, otro WhatsApp): el cliente pasa a ese sitio. Solo cuando este sitio ofrece varias sedes (en el de una sola sede nunca se redirige: sería un bucle).
    const destino = sedes.length > 1 ? redirecciones[id] : undefined
    if (destino) {
      setRedirigiendo(sedes.find((s) => s.id === id)?.nombre ?? '')
      const url = new URL(destino); if (campana && !url.searchParams.has('c')) url.searchParams.set('c', campana)
      window.location.assign(url.toString()); return
    }
    setSedeId(id); setUbicacion(ubicInicial(id)); setHora(''); setSel([]); setSlots(null); setModo(puedeElegirDe(id) ? null : 'asesor') }
  // enlace directo a una sede: /reservar/<negocio>?sede=<nombre de la sede>
  useEffect(() => {
    if (!conSedes || sedeId) return
    const q = new URLSearchParams(window.location.search).get('sede'); if (!q) return
    const s = sedes.find((x) => x.id === q || sinTildes(x.nombre) === sinTildes(q)); if (s) elegirSede(s.id)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // horarios: se vuelven a pedir cuando cambia el día, la cantidad de personas, la ubicación o la sede
  useEffect(() => {
    if (!listo) return
    if (cfg.personas_sin_reserva.includes(personas) || sinTipo) { setSlots(null); setTurnos([]); setErrorSlots(null); setCargandoSlots(false); if (sinTipo) setHora(''); return }   // esa cantidad no se reserva (orden de llegada), o falta elegir el tipo de reserva
    let vivo = true
    setCargandoSlots(true); setErrorSlots(null)
    const t = setTimeout(async () => {
      const r = await conLimite(consultarHorarios(slug, fecha, personas, ubicacion, sedeId, tipo), TIEMPO_MAX_CONSULTA_MS).catch(() => 'fallo' as const)
      if (!vivo) return
      setCargandoSlots(false)
      if (r === 'tiempo' || r === 'fallo') { setSlots(null); setTurnos([]); setErrorSlots(conCodigo('No pudimos buscar los horarios. Revisá tu conexión y volvé a intentar.', r === 'tiempo' ? 2001 : 2002)); return }
      if (!r.ok) { setSlots(null); setTurnos([]); setErrorSlots(r.error); return }
      setSlots(r.slots); setTurnos(r.turnos)
      const pedido = turnoPedido.current; turnoPedido.current = null
      const delTurno = pedido ? r.turnos.find((tn) => !tn.cerrado && tn.nombre.trim().toLowerCase() === pedido.toLowerCase()) : null
      const horaDelTurno = delTurno ? r.slots.find((s) => s.disponible && delTurno.horas.includes(s.hora))?.hora ?? '' : ''
      setHora((h) => (r.slots.some((s) => s.hora === h && s.disponible) ? h : horaDelTurno))
    }, 250)
    return () => { vivo = false; clearTimeout(t) }
  }, [slug, fecha, personas, ubicacion, sedeId, listo, tipo, sinTipo, cfg.personas_sin_reserva])

  // ubicaciones sin lugar ese día: se tachan, y si la elegida quedó completa se pasa sola a la primera que tenga (salvo que venga de un enlace o haya lista de espera)
  useEffect(() => {
    if (!listo || ubicaciones.length < 2 || automatica || cfg.personas_sin_reserva.includes(personas)) { setCompletas([]); return }
    let vivo = true
    const t = setTimeout(async () => {
      const r = await conLimite(consultarUbicacionesCompletas(slug, fecha, personas, ubicaciones, sedeId, tipo), TIEMPO_MAX_CONSULTA_MS).catch(() => 'fallo' as const)
      if (!vivo) return
      const llenas = r === 'tiempo' || r === 'fallo' ? [] : r
      setCompletas(llenas)
      if (ubicacion !== '*' && llenas.includes(ubicacion) && !ubicDeEnlace.current && !listaEspera) {
        const libre = ubicaciones.find((u) => !llenas.includes(u))
        if (libre) { setUbicacion(libre); setSel([]); setModo(puedeElegir ? null : 'asesor') }
      }
    }, 250)
    return () => { vivo = false; clearTimeout(t) }
  }, [slug, fecha, personas, sedeId, listo, tipo, automatica, ubicaciones.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps

  // plano: cuando se eligió horario y la persona quiere elegir mesa
  useEffect(() => {
    if (!listo || !hora || modo !== 'elegir') { setPlano(null); return }
    let vivo = true
    setCargandoPlano(true); setErrorPlano(null); setSel([])
    void (async () => {
      const r = await conLimite(consultarPlano(slug, fecha, hora, personas, ubicacion, sedeId), TIEMPO_MAX_CONSULTA_MS).catch(() => 'fallo' as const)
      if (!vivo) return
      setCargandoPlano(false)
      if (r === 'tiempo' || r === 'fallo') { setPlano(null); setErrorPlano(conCodigo('No pudimos cargar el plano. Podés pedir que un asesor elija tu mesa.', r === 'tiempo' ? 3001 : 3002)); return }
      if (!r.ok) { setPlano(null); setErrorPlano(r.error); return }
      setPlano({ salones: r.salones, mesas: r.mesas }); setSalonId(r.salones[0]?.id ?? '')
    })()
    return () => { vivo = false }
  }, [slug, fecha, hora, personas, ubicacion, modo, sedeId, listo])

  const mesasSel = useMemo(() => (plano?.mesas ?? []).filter((m) => sel.includes(m.id)), [plano, sel])
  const total = mesasSel.reduce((s, m) => ({ min: s.min + m.capacidad_min, max: s.max + m.capacidad }), { min: 0, max: 0 })
  const seleccionValida = mesasSel.length > 0 && personas >= total.min && personas <= total.max && (mesasSel.length === 1 || mesasSel.every((m) => m.movil))
  const salon = plano?.salones.find((s) => s.id === salonId) ?? null
  // las mesas que no sirven para este grupo (ni solas ni sumadas a las ya elegidas) se ven bloqueadas
  const mesasVisibles = useMemo(() => conBloqueos(plano?.mesas ?? [], personas, sel), [plano, personas, sel])

  const tocarMesa = (m: MesaWeb) => {
    setAviso(null)
    if (m.estado === 'ocupada') { setAviso(`La mesa ${m.numero} ya está reservada a esa hora.`); return }
    if (m.estado === 'no_apta') {
      const b = bloqueoPorCapacidad(m, personas, mesasSel)
      setAviso(b?.motivo === 'suma' ? tr(`La mesa ${m.numero} no se puede sumar: juntas piden al menos ${b.minimo} personas y tu reserva es de ${personas}. Sacá una mesa si querés cambiarla.`) : `La mesa ${m.numero} es para ${rango(m)} personas (tu reserva es de ${personas}).`)
      return
    }
    if (m.estado !== 'disponible') return
    if (sel.includes(m.id)) { setSel(sel.filter((i) => i !== m.id)); return }
    const actuales = (plano?.mesas ?? []).filter((x) => sel.includes(x.id))
    if (m.movil && actuales.length > 0 && actuales.every((x) => x.movil)) { if (actuales.length >= cfg.max_mesas) { setAviso(`Se pueden juntar hasta ${cfg.max_mesas} mesas.`); return }; setSel([...sel, m.id]); return }
    if (actuales.length > 0) setAviso(m.movil ? 'Se cambió la mesa elegida: las móviles solo se juntan con otras móviles.' : 'Las mesas fijas no se juntan: elegiste esta en lugar de la anterior.')
    setSel([m.id])
  }

  /** En la demo (sitio dentro del celular de /demo) el mensaje de WhatsApp no se abre: se le pasa al chat de la pantalla, que lo muestra y responde como el bot. */
  const emularWhatsapp = (url: string): boolean => {
    if (!demo || typeof window === 'undefined' || window.parent === window) return false
    window.parent.postMessage({ tipo: 'rs-demo-whatsapp', texto: new URL(url).searchParams.get('text') ?? '' }, window.location.origin)
    return true
  }
  const listoParaDatos = !!hora && (promos.length === 0 || !!promoElegida) && (!menuObligatorio || !!menuElegido) && (cualquiera || modo === 'asesor' || (modo === 'elegir' && seleccionValida))
  const enviar = (e: React.FormEvent) => {
    e.preventDefault(); if (enviando) return; setError(null)
    if (!!form.cumple_dia !== !!form.cumple_mes) { setError(tr('Completá el día y el mes del cumpleaños, o dejá los dos vacíos.')); return }
    setEnviando(true)
    start(async () => {
      // Si el envío no responde (mala conexión) o falla, el botón no queda en "Guardando…" para siempre: se avisa y se puede tocar de nuevo con los datos cargados.
      let r: ResultadoReserva | { tecnico: CodigoError }
      try {
        r = await enviarSolicitud(slug, { sede: sedeId, fecha, hora, personas, ubicacion, tipo, opcion: promoElegida?.id ?? '', menu: menuElegido?.id ?? (pideDeCarta ? 'carta' : ''), campana, ...form, cumple_anio: form.cumple_dia && form.cumple_mes ? form.cumple_anio : '', nombre: unirNombre(form.nombre, form.apellido), mesas: modo === 'elegir' ? sel : [] })
      } finally { setEnviando(false) }
      if ('tecnico' in r) { setError(conCodigo('No pudimos guardar tu reserva. Revisá tu conexión y tocá de nuevo el botón.', r.tecnico)); refDatos.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return }
      if (r.ok) {
        // Primero se dibuja la pantalla "Último paso" (con el botón Enviar por WhatsApp) y recién después se abre WhatsApp: si el celular cambia de app antes de dibujarla,
        // el cliente vuelve y encuentra el formulario congelado en "Guardando…". Además, un toque directo en el botón es lo que abre la app de forma más confiable en iPhone.
        const destino = r.directo ? null : urlWA(r)
        flushSync(() => setResultado(r))
        window.scrollTo({ top: 0 })
        if (destino && demo && typeof window !== 'undefined' && window.parent !== window) {
          setTimeout(() => emularWhatsapp(destino), ESPERA_ANTES_DE_WHATSAPP_MS + 700)   // se alcanza a ver el «Último paso», como cuando WhatsApp se abre solo
        } else if (destino) {
          // Si 4 s después de intentar abrir WhatsApp la página sigue a la vista (nunca se ocultó), se avisa con un código.
          let salio = false
          const alOcultar = () => { if (document.visibilityState === 'hidden') salio = true }
          document.addEventListener('visibilitychange', alOcultar); window.addEventListener('pagehide', () => { salio = true }, { once: true })
          setTimeout(() => {
            window.location.href = destino
            setTimeout(() => { document.removeEventListener('visibilitychange', alOcultar); if (!salio) setNoAbrioWA(true) }, 4000)
          }, ESPERA_ANTES_DE_WHATSAPP_MS)
        }
      } else { setError(r.error); refDatos.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
    })
  }
  const campo = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))
  // turnos sin hora: el cliente ve el nombre del turno (Almuerzo, Cena) en lugar del horario
  const cuando = (h: string) => cuandoTexto(h, slots, turnos)
  const cuandoVista = (h: string) => { const c = cuando(h); return c === h ? verHora(h) : c }   // lo que se lee en pantalla; el mensaje de WhatsApp sigue en 24 h
  const fechaTxt = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
  // La reserva se registra recién cuando el cliente manda el mensaje por WhatsApp (como el pedido de Toque): acá solo hay una solicitud en espera.
  // El código del mensaje es lo que une el mensaje con la solicitud; el teléfono es el de quien escribe, por eso no lo pedimos en el formulario.
  const urlWA = (r: Extract<ResultadoReserva, { ok: true }>) => {
    const tipoTxt = tipos.find((t) => t.value === tipo)?.label ?? ''
    const plantilla = cfg.texto_whatsapp?.trim() || PLANTILLA_WA_DEFECTO
    const turnoSinHora = cuando(r.hora) !== r.hora ? cuando(r.hora) : ''
    const texto = renderPlantillaWA(plantilla, {
      negocio: tituloSitio || cfg.titulo || nombre, codigo: r.codigo, sede: r.sede ?? '', nombre_pila: form.nombre.trim(), apellido: form.apellido.trim(), cumple: form.cumple_dia && form.cumple_mes ? `${form.cumple_dia.padStart(2, '0')}-${form.cumple_mes.padStart(2, '0')}` : '', nombre: unirNombre(form.nombre, form.apellido), dia: fechaTxt(r.fecha), hora: turnoSinHora && plantilla.includes('{turno}') ? '' : turnoSinHora || r.hora, turno: turnoSinHora, personas: String(r.personas),
      ubicacion: automatica ? '' : r.ubicacion ?? (cualquiera ? etiquetaCualquiera : ''), tipo: tipoTxt, promo: promoElegida ? (resumenPromoElegida({ nombre: promoElegida.nombre, modo: promoElegida.modo, personas: r.personas, total: totalPromo({ precio: promoElegida.precio, modo_precio: promoElegida.modo }, r.personas) }) ?? '') : '', mesa: r.mesas ? r.mesas : puedeElegir ? 'que la elija el local' : '', comentarios: form.observaciones.trim(),
    })
    return `https://wa.me/${(r.whatsapp || sede?.whatsapp || whatsapp).replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`
  }

  if (resultado?.directo) {
    // Sede sin WhatsApp: la reserva ya quedó registrada en el CRM, sujeta a confirmación. No hay mensaje que mandar ni redirección.
    return (
      <div className="relative isolate min-h-screen pb-10">
        <Adorno marca={marca} />
        <Banner nombre={tituloSitio || cfg.titulo || nombre} subtitulo={subtituloSitio || cfg.subtitulo} prueba={cfg.modo_prueba} marca={marca} variante={variante} />
        <main className="mx-auto max-w-lg space-y-4 px-4 py-8 text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-rs-ok/15 text-rs-ok"><Check size={28} /></div>
          <h1 className="text-xl font-bold">¡Recibimos tu reserva!</h1>
          <p className="text-sm text-rs-muted">Quedó registrada y está <b className="text-rs-text">sujeta a confirmación</b>{tr(': el local la revisa y se comunica con vos al teléfono que dejaste para confirmarla.')}</p>
          {resultado.numero != null && <p className="text-3xl font-bold tracking-widest text-rs-lime" aria-label="Número de reserva">#{resultado.numero}</p>}
          <div className="card space-y-1 p-4 text-left text-sm">
            {resultado.sede && <p><span className="text-rs-muted">Sede:</span> <b>{resultado.sede}</b></p>}
            <p><span className="text-rs-muted">Día:</span> <b className="capitalize">{fechaTxt(resultado.fecha)}</b> · {cuandoVista(resultado.hora)}</p>
            <p><span className="text-rs-muted">Personas:</span> <b>{resultado.personas}</b>{resultado.ubicacion ? <> · <span className="text-rs-muted">Ubicación:</span> <b>{ubicTexto(resultado.ubicacion)}</b></> : null}</p>
            {(resultado.mesas || puedeElegir) && <p><span className="text-rs-muted">Mesa:</span> <b>{resultado.mesas ? tr(`Mesa ${resultado.mesas} (la confirmamos con vos)`) : 'La elige un asesor'}</b></p>}
            {form.telefono.trim() && <p><span className="text-rs-muted">Teléfono:</span> <b>{form.telefono.trim()}</b></p>}
          </div>
          {resultado.mensaje && <p className="whitespace-pre-line text-sm text-rs-muted">{resultado.mensaje}</p>}
          <p className="text-xs text-rs-muted">{tr('Guardá este número de reserva por si necesitás comunicarte con el local.')}</p>
          <button type="button" onClick={() => { setResultado(null); setHora(''); setSel([]); setForm({ nombre: '', apellido: '', telefono: '', cumple_dia: '', cumple_mes: '', cumple_anio: '', observaciones: '', web: '' }); setModo(puedeElegir ? null : 'asesor') }} className="btn w-full">Hacer otra reserva</button>
          <PieRisto logo={logoRisto} />
        </main>
      </div>
    )
  }

  if (resultado) {
    return (
      <div className="relative isolate min-h-screen pb-10">
        <Adorno marca={marca} />
        <Banner nombre={tituloSitio || cfg.titulo || nombre} subtitulo={subtituloSitio || cfg.subtitulo} prueba={cfg.modo_prueba} marca={marca} variante={variante} />
        <main className="mx-auto max-w-lg space-y-4 px-4 py-8 text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-rs-warn/15 text-rs-warn"><MessageCircle size={28} /></div>
          <h1 className="text-xl font-bold">{tr('¡Último paso: mandá el mensaje por WhatsApp!')}</h1>
          <p className="text-sm text-rs-muted">Tu reserva <b className="text-rs-text">todavía no está registrada</b>: queda en espera hasta que nos escribas. Se abre WhatsApp con tu solicitud ya escrita: <b className="text-rs-text">{tr('enviála sin cambiarla')}</b> (lleva tu código).</p>
          <p className="text-3xl font-bold tracking-widest text-rs-lime" aria-label="Tu código">{resultado.codigo}</p>
          <div className="card space-y-1 p-4 text-left text-sm">
            {resultado.sede && <p><span className="text-rs-muted">Sede:</span> <b>{resultado.sede}</b></p>}
            <p><span className="text-rs-muted">Día:</span> <b className="capitalize">{fechaTxt(resultado.fecha)}</b> · {cuandoVista(resultado.hora)}</p>
            <p><span className="text-rs-muted">Personas:</span> <b>{resultado.personas}</b>{(resultado.ubicacion || cualquiera) && !automatica ? <> · <span className="text-rs-muted">Ubicación:</span> <b>{resultado.ubicacion ?? etiquetaCualquiera}</b></> : null}</p>
            {(resultado.mesas || puedeElegir) && <p><span className="text-rs-muted">Mesa:</span> <b>{resultado.mesas ? tr(`Mesa ${resultado.mesas} (la confirmamos con vos)`) : 'La elige un asesor'}</b></p>}
          </div>
          {resultado.mensaje && <p className="whitespace-pre-line text-sm text-rs-muted">{resultado.mensaje}</p>}
          <a href={urlWA(resultado)} onClick={(e) => { if (emularWhatsapp(urlWA(resultado))) e.preventDefault() }} className="btn btn-primary h-12 w-full text-base"><MessageCircle size={18} />Enviar por WhatsApp</a>
          {noAbrioWA && <p role="alert" className="rounded-md border border-rs-danger/40 bg-rs-danger/10 px-3 py-2 text-sm text-rs-danger">{tr(conCodigo('WhatsApp no se abrió solo. Tocá el botón "Enviar por WhatsApp".', 5001))}</p>}
          <p className="text-xs text-rs-muted">{tr('Si WhatsApp no se abrió, tocá el botón. La solicitud espera 48 horas. Después de que escribas, un asesor te confirma la reserva.')}</p>
          <button type="button" onClick={() => { setResultado(null); setHora(''); setSel([]); setForm({ nombre: '', apellido: '', telefono: '', cumple_dia: '', cumple_mes: '', cumple_anio: '', observaciones: '', web: '' }); setModo(puedeElegir ? null : 'asesor') }} className="btn w-full">Hacer otra reserva</button>
          <PieRisto logo={logoRisto} />
        </main>
      </div>
    )
  }

  const chip = (activo: boolean) => 'inline-flex h-9 items-center rounded-full border px-3.5 text-sm font-medium transition ' + (activo ? 'border-rs-lime/70 bg-rs-lime/15 font-semibold text-rs-lime' : 'border-rs-control text-rs-muted hover:border-rs-lime/40 hover:text-rs-text')
  return (
    <div className="relative isolate min-h-screen pb-10">
      <Adorno marca={marca} />
      <Banner nombre={tituloSitio || cfg.titulo || nombre} subtitulo={subtituloSitio || cfg.subtitulo} prueba={cfg.modo_prueba} marca={marca} variante={variante} />
      <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
        {cfg.mensaje && !sede?.mensaje && <p className="whitespace-pre-line rounded-md bg-rs-raised/60 px-3 py-2 text-sm text-rs-muted">{cfg.mensaje}</p>}

        {/* 0. sede */}
        {conSedes && sedes.length > 1 && selectorSutil && (
          <SelectorSedeSutil titulo="1 · ¿En qué sede?" aviso={redirigiendo ? tr(`Te llevamos al sitio de reservas de ${redirigiendo}…`) : ''}
            items={sedes.map((x) => ({ key: x.id, nombre: x.nombre, activa: sedeId === x.id, onClick: () => elegirSede(x.id), direccion: x.direccion, maps_url: x.maps_url, mensaje: x.mensaje, nota: x.elegir_mesa && x.tiene_plano ? tr('Podés elegir tu mesa en el plano') : null }))} />
        )}
        {conSedes && sedes.length > 1 && !selectorSutil && (
          <section className="card space-y-3 p-4">
            <h2 className="font-bold">1 · ¿En qué sede?</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {sedes.map((s) => (
                <button key={s.id} type="button" onClick={() => elegirSede(s.id)} aria-pressed={sedeId === s.id}
                  className={'rounded-rs-lg border p-3 text-left transition ' + (sedeId === s.id ? 'border-rs-lime/70 bg-rs-lime/10' : 'border-rs-control hover:border-rs-lime/40')}>
                  <span className="block font-semibold">{s.nombre}</span>
                  {s.direccion && <span className="mt-0.5 flex items-start gap-1 text-xs text-rs-muted"><MapPin size={12} className="mt-0.5 shrink-0" />{s.direccion}</span>}
                  {s.elegir_mesa && s.tiene_plano && <span className="mt-1 block text-[11px] font-semibold text-rs-ok">{tr('Podés elegir tu mesa en el plano')}</span>}
                </button>
              ))}
            </div>
            {redirigiendo && <p role="status" className="rounded-md bg-rs-raised/60 px-3 py-2 text-sm text-rs-muted">{tr(`Te llevamos al sitio de reservas de ${redirigiendo}…`)}</p>}
            {sede?.maps_url && <a href={sede.maps_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-rs-lime hover:underline"><MapPin size={12} />Ver {sede.nombre} en el mapa</a>}
            {sede?.mensaje && <p className="whitespace-pre-line rounded-md bg-rs-raised/60 px-3 py-2 text-sm text-rs-muted">{sede.mensaje}</p>}
          </section>
        )}

        {/* 0. sede (sitio de UNA sola sede con sedes hermanas): el mismo paso 1, con la sede de este sitio ya elegida; las otras llevan a su sitio */}
        {sedes.length === 1 && hermanas.length > 0 && (
          <SelectorSedeSutil titulo="1 · ¿En qué sede?"
            items={[...hermanas.map((h) => { const url = new URL(h.url); if (campana && !url.searchParams.has('c')) url.searchParams.set('c', campana); return { key: h.nombre, nombre: h.nombre, activa: false, href: url.toString(), direccion: h.direccion } }),
              { key: sedes[0].id, nombre: sedes[0].nombre, activa: true, fija: true, direccion: sedes[0].direccion, maps_url: sedes[0].maps_url, mensaje: sedes[0].mensaje, nota: sedes[0].elegir_mesa && sedes[0].tiene_plano ? tr('Podés elegir tu mesa en el plano') : null }]} />
        )}

        {/* 0. sede (negocio sin sedes que comparte sitio con otros, como Cosme Alberdi y Cosme Río): mismo paso 1, con este negocio ya elegido; los otros llevan a su sitio */}
        {!conSedes && hermanas.some((h) => h.propia) && (
          <SelectorSedeSutil titulo="1 · ¿En qué sede?"
            items={hermanas.map((h) => { if (h.propia) return { key: h.nombre, nombre: h.nombre, activa: true, fija: true, direccion: h.direccion, maps_url: h.maps_url }; const url = new URL(h.url); if (campana && !url.searchParams.has('c')) url.searchParams.set('c', campana); return { key: h.nombre, nombre: h.nombre, activa: false, href: url.toString(), direccion: h.direccion } })} />
        )}

        {/* 1. cuándo y cuántos */}
        {listo && (
        <section className="card space-y-4 p-4">
          <h2 className="font-bold">{conPasoSede ? 2 : 1} · ¿Cuándo y cuántos?</h2>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="rw_fecha">Día</label><FechaInput id="rw_fecha" value={fecha} min={hoy} max={sumarDias(hoy, cfg.dias_adelante)} deshabilitado={(d) => diasCerrados.has(d)} onChange={(v) => v && setFecha(v)} /></div>
            <div>
              <span className="label">Personas</span>
              <div className="flex h-9 items-center justify-between rounded-rs border border-rs-control px-1">
                <button type="button" onClick={() => setPersonas((p) => Math.max(cfg.personas_min, p - 1))} aria-label="Una persona menos" className="grid h-7 w-7 place-items-center rounded-full hover:bg-rs-raised"><Minus size={14} /></button>
                <span className="font-bold tabular-nums" aria-live="polite"><Users size={13} className="mr-1 inline text-rs-muted" />{personas}</span>
                <button type="button" onClick={() => setPersonas((p) => Math.min(cfg.personas_max, p + 1))} aria-label="Una persona más" className="grid h-7 w-7 place-items-center rounded-full hover:bg-rs-raised"><Plus size={14} /></button>
              </div>
            </div>
          </div>
          {cfg.personas_sin_reserva.includes(personas) && (
            <div data-orden-llegada role="status" className="rounded-md bg-rs-warn/10 px-3 py-2 text-sm text-rs-warn">{tr('Para este caso en particular no tomamos reserva: podés acercarte por orden de llegada y se te va a asignar una mesa.')}</div>
          )}
          {avisosCierre.length > 0 && (
            <div data-avisos-cierre role="note" className="rounded-md bg-rs-warn/10 px-3 py-2 text-xs text-rs-warn">
              <p className="font-semibold">Avisos del local</p>
              <ul className="mt-1 space-y-0.5">
                {avisosCierre.map((a, i) => <li key={i} className={a.fecha === fecha ? 'font-semibold' : ''}>{fechaLarga(a.fecha)} · {a.ubicaciones?.length ? `${a.ubicaciones.join(', ')} · ` : ''}{a.desde ? `${a.desde}–${a.hasta} h` : 'cerrado todo el día'}: {a.motivo}</li>)}
              </ul>
            </div>
          )}
          {showsDelDia.map((s) => <TarjetaShow key={s.id} show={s} aviso="Ese día hay show" formato={formato} />)}
          {ubicaciones.length > 0 && !automatica && <div><span className="label">Ubicación</span><div className="flex flex-wrap gap-2">{ubicaciones.map((u) => { const llena = completas.includes(u); return <button key={u} type="button" disabled={llena && !listaEspera} onClick={() => { ubicDeEnlace.current = false; setUbicacion(u); setSel([]); setModo(puedeElegir ? null : 'asesor') }} aria-pressed={ubicacion === u} title={llena ? 'Completo ese día' : undefined} className={chip(ubicacion === u) + (llena ? ' opacity-50' + (listaEspera ? '' : ' cursor-not-allowed') : '')}><span className={llena ? 'line-through' : ''}>{u}</span>{llena && <span className="ml-1.5 text-[10px] font-semibold uppercase">Completo</span>}</button> })}{ofreceCualquiera && <button type="button" onClick={() => { setUbicacion('*'); setSel([]); setModo('asesor') }} aria-pressed={cualquiera} className={chip(cualquiera)}>{etiquetaCualquiera}</button>}</div></div>}
          {tipos.length === 0 && <p role="status" className="rounded-md bg-rs-warn/10 px-3 py-2 text-sm text-rs-warn">{tr('Ese día no hay reservas disponibles por acá. Probá con otro día.')}</p>}
          {tipos.length > 1 && <div><span className="label">Tipo de reserva</span><div className="flex flex-wrap gap-2">{tipos.map((t) => <button key={t.value} type="button" onClick={() => { tipoPedido.current = null; setSinElegirTipo(false); setTipo(t.value) }} aria-pressed={!sinTipo && tipo === t.value} className={chip(!sinTipo && tipo === t.value)}>{t.label}</button>)}</div></div>}
          {(tipoSel?.descripcion || promos.length > 0) && (
            <div className="space-y-2" data-promos>
              {tipoSel?.descripcion && <p className="whitespace-pre-line rounded-md bg-rs-raised/50 px-3 py-2 text-sm text-rs-muted">{tipoSel.descripcion}</p>}
              {promos.length > 0 && (
                <div>
                  <span className="label">{tr('Elegí tu promo')}</span>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {promos.map((p) => (
                      <button key={p.id} type="button" onClick={() => setOpcion(p.id)} aria-pressed={opcion === p.id} data-promo={p.nombre}
                        className={'rounded-rs-lg border p-3 text-left transition ' + (opcion === p.id ? 'border-rs-lime/70 bg-rs-lime/10' : 'border-rs-control hover:border-rs-lime/40')}>
                        <span className="block font-semibold">{p.nombre}</span>
                        {p.descripcion && <span className="mt-0.5 block whitespace-pre-line text-xs text-rs-muted">{p.descripcion}</span>}
                        {p.especial && p.precio !== null && (
                          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                            {p.lista !== null && descuentoPct(p.precio, p.lista) > 0 && <><span className="text-rs-muted line-through">{textoPrecioPromo({ precio: p.lista, modo_precio: p.modo })}</span><span className="rounded-full bg-rs-warn/15 px-2 py-0.5 font-bold text-rs-warn">-{descuentoPct(p.precio, p.lista)}% OFF</span></>}
                            <span className="rounded-full bg-rs-lime/15 px-2 py-0.5 font-semibold text-rs-lime">{p.motivo || 'Precio especial'}</span>
                          </span>
                        )}
                        <span className={'block text-sm font-semibold text-rs-lime' + (p.especial ? '' : ' mt-1')}>{p.precio === null ? 'Precio a consultar' : textoPromo(p)}</span>
                        {p.especial && p.precio !== null && <span className="mt-0.5 block text-[11px] font-semibold text-rs-warn">{p.desde && p.desde === p.hasta ? 'Precio especial solo para este día' : p.hasta ? `Precio especial hasta el ${p.hasta.slice(8)}/${p.hasta.slice(5, 7)}` : ''}</span>}
                      </button>
                    ))}
                  </div>
                  {!promoElegida && <p role="status" className="mt-1.5 text-xs text-rs-warn">{tr('Elegí una promo para seguir con la reserva.')}</p>}
                </div>
              )}
            </div>
          )}
          <div>
            <span className="label">Horario</span>
            {sinTipo ? <p role="status" data-elegir-tipo className="text-sm text-rs-muted">{tr('Elegí el tipo de reserva para ver los horarios.')}</p> : cargandoSlots && !slots ? <p className="text-sm text-rs-muted">Buscando horarios…</p> : errorSlots ? <p role="alert" className="text-sm text-rs-danger">{errorSlots}</p> : (
              <>
                <HorariosAgrupados slots={slots ?? []} turnos={turnos} cargando={cargandoSlots} renderSlot={(s, texto) => (
                  <button key={s.hora} type="button" disabled={!s.disponible} onClick={() => { setHora(s.hora); setModo(cualquiera || !puedeElegir ? 'asesor' : null); setSel([]) }} aria-pressed={hora === s.hora}
                    className={chip(hora === s.hora) + (s.disponible ? '' : ' cursor-not-allowed line-through opacity-50') + (s.aviso && s.disponible ? ' !h-auto min-h-9 py-1' : '')} title={s.disponible ? s.aviso : MOTIVO[s.motivo ?? 'fuera_de_rango']}>
                    {s.aviso && s.disponible ? <span className="flex flex-col items-center leading-tight"><span>{texto ?? verHora(s.hora)}</span><span className="text-[10px] font-semibold text-rs-warn">{s.aviso}</span></span> : (texto ?? verHora(s.hora))}{!s.disponible && <span className="ml-1.5 text-[10px] font-semibold uppercase no-underline">{MOTIVO[s.motivo ?? 'fuera_de_rango']}</span>}
                  </button>
                )} />
                {cfg.tolerancia_min && slots && slots.length > 0 && <p data-tolerancia className="mt-2 flex items-center gap-1.5 text-xs text-rs-muted"><Clock size={13} className="shrink-0" />Tolerancia: {cfg.tolerancia_min} minutos. Pasado ese tiempo desde el horario reservado, la mesa puede liberarse.</p>}
                {listaEspera && slots && !cargandoSlots && <div className="mt-3"><AnotarseEspera slug={slug} local={tituloSitio || cfg.titulo || nombre} campana={campana} sede={sedeId} tipo={tipo} fecha={fecha} personas={personas} ubicacion={ubicacion} ubicaciones={ubicaciones} slots={slots} variante={variante} /></div>}
                {slots && slots.length === 0 && <p className="text-sm text-rs-muted">{tipos.length > 1 && tipoSel ? tr(`No hay horarios de “${tipoSel.label}” para este día. Probá con otro día o con otro tipo de reserva.`) : 'No hay horarios para este día.'}</p>}
              </>
            )}
          </div>
          {pideMenu && (
            <div data-menus-grupo>
              <span className="label">{tr(menuObligatorio ? 'Elegí el menú del grupo' : 'Menú para tu grupo (opcional)')}</span>
              {menuObligatorio
                ? <p className="mb-2 text-xs text-rs-muted">{tr(`Para grupos de ${cfg.menu_grupo_obligatorio_desde} o más personas hay que elegir un menú.`)}</p>
                : cfg.menu_grupo_recomendacion && <p data-recomendacion-menus className="mb-3 whitespace-pre-line text-sm font-semibold">{cfg.menu_grupo_recomendacion}</p>}
              {cfg.menu_grupo_nota && <p data-nota-menus className="mb-2 whitespace-pre-line rounded-md bg-rs-warn/10 px-3 py-2 text-sm text-rs-warn">{cfg.menu_grupo_nota}</p>}
              <div className="grid gap-2 sm:grid-cols-2">
                {menusDelTurno.map((m) => (
                  <button key={m.id} type="button" onClick={() => elegirMenu(m.id)} aria-pressed={menu === m.id} data-menu={m.nombre}
                    className={'rounded-rs-lg border p-3 text-left transition ' + (menu === m.id ? 'border-rs-lime/70 bg-rs-lime/10' : 'border-rs-control hover:border-rs-lime/40')}>
                    <span className="block font-semibold">{m.nombre}</span>
                    {m.descripcion && <span className="mt-0.5 block whitespace-pre-line text-xs text-rs-muted">{m.descripcion}</span>}
                    <span className="mt-1 block text-sm font-semibold text-rs-lime">{textoPrecioPromo({ precio: m.precio, modo_precio: m.modo })}</span>
                  </button>
                ))}
                {!menuObligatorio && cfg.menu_grupo_carta && (
                  <button type="button" onClick={() => elegirMenu('carta')} aria-pressed={menu === 'carta'} data-menu-carta
                    className={'rounded-rs-lg border p-3 text-left transition sm:col-span-2 ' + (menu === 'carta' ? 'border-rs-lime/70 bg-rs-lime/10' : 'border-rs-control hover:border-rs-lime/40')}>
                    <span className="block font-semibold">{tr('Vamos a pedir de la carta para compartir')}</span>
                    <span className="mt-0.5 block text-xs text-rs-muted">{tr('Elegís los platos en el local.')}</span>
                  </button>
                )}
              </div>
              {menuObligatorio && !menuElegido && <p role="status" className="mt-1.5 text-xs text-rs-warn">{tr('Elegí un menú para seguir con la reserva.')}</p>}
            </div>
          )}
        </section>
        )}

        {/* 2. mesa */}
        {listo && hora && !cualquiera && (
          <section className="card space-y-3 p-4">
            <h2 className="font-bold">{conPasoSede ? 3 : 2} · Tu mesa</h2>
            {puedeElegir && (
              <div className="grid gap-2 sm:grid-cols-2">
                <button type="button" onClick={() => setModo('elegir')} aria-pressed={modo === 'elegir'} className={'rounded-rs-lg border p-3 text-left transition ' + (modo === 'elegir' ? 'border-rs-lime/70 bg-rs-lime/10' : 'border-rs-control hover:border-rs-lime/40')}><span className="block font-semibold">Elegir mi mesa</span><span className="text-xs text-rs-muted">La ves en el plano del salón</span></button>
                <button type="button" onClick={() => { setModo('asesor'); setSel([]) }} aria-pressed={modo === 'asesor'} className={'rounded-rs-lg border p-3 text-left transition ' + (modo === 'asesor' ? 'border-rs-lime/70 bg-rs-lime/10' : 'border-rs-control hover:border-rs-lime/40')}><span className="block font-semibold">Que un asesor la elija</span><span className="text-xs text-rs-muted">Te asignamos la mejor mesa disponible</span></button>
              </div>
            )}
            {modo === 'elegir' && (
              cargandoPlano ? <p className="text-sm text-rs-muted">Cargando el plano…</p> : errorPlano ? <p role="alert" className="text-sm text-rs-danger">{errorPlano}</p> : plano && plano.salones.length === 0 ? <p className="text-sm text-rs-muted">Todavía no hay un plano cargado para esta ubicación: un asesor va a elegir tu mesa.</p> : plano && (
                <div className="space-y-3">
                  {plano.salones.length > 1 && <div className="flex flex-wrap gap-2">{plano.salones.map((s) => <button key={s.id} type="button" onClick={() => setSalonId(s.id)} className={chip(salonId === s.id)}>{s.nombre}</button>)}</div>}
                  {salon && <PlanoWeb salon={salon} mesas={mesasVisibles.filter((m) => m.salon_id === salon.id)} sel={sel} onTocar={tocarMesa} />}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-rs-muted">
                    <Leyenda clase="border-rs-ok/70 bg-rs-ok/15" t="Disponible" /><Leyenda clase="border-rs-lime bg-rs-lime/30" t="Tu elección" /><Leyenda clase="border-rs-muted/40 bg-rs-raised/40 opacity-60" t="No disponible" /><Leyenda clase="border-dashed border-rs-ok/70 bg-rs-ok/15" t="Móvil (se puede juntar)" />
                  </div>
                  {salon && (() => { const t = avisoCapacidadMinima(plano.mesas.filter((m) => m.salon_id === salon.id), personas); return t ? <p role="status" className="rounded-md border border-rs-warn/40 bg-rs-warn/10 px-3 py-2 text-sm text-rs-warn">{t}</p> : null })()}
                  {aviso && <p role="status" className="text-sm text-rs-warn">{tr(aviso)}</p>}
                  <p className={'rounded-md px-3 py-2 text-sm ' + (mesasSel.length === 0 ? 'bg-rs-raised/50 text-rs-muted' : seleccionValida ? 'bg-rs-ok/10 text-rs-ok' : 'bg-rs-warn/10 text-rs-warn')} role="status">
                    {mesasSel.length === 0 ? tr(`Tocá una mesa disponible. Para ${personas} personas se muestran las que entran; las punteadas se pueden juntar para grupos grandes.`)
                      : seleccionValida ? `Mesa ${mesasSel.map((m) => m.numero).join(' + ')} · entran de ${total.min} a ${total.max} personas ✓`
                      : personas > total.max ? tr(`Mesa ${mesasSel.map((m) => m.numero).join(' + ')}: entran hasta ${total.max} y son ${personas}. ${mesasSel.every((m) => m.movil) ? 'Sumá otra mesa móvil.' : 'Elegí otra mesa.'}`)
                      : tr(`Mesa ${mesasSel.map((m) => m.numero).join(' + ')}: piden al menos ${total.min} personas y son ${personas}. Sacá una mesa o elegí otra.`)}
                  </p>
                </div>
              )
            )}
            {modo === 'asesor' && <p className="rounded-md bg-rs-raised/50 px-3 py-2 text-sm text-rs-muted">Perfecto: un asesor revisa tu reserva y te asigna la mejor mesa disponible.</p>}
          </section>
        )}

        {/* 3. datos */}
        {listo && listoParaDatos && (
          <section ref={refDatos} className="card p-4">
            <h2 className="mb-3 font-bold">{(cualquiera ? 2 : 3) + (conPasoSede ? 1 : 0)} · Tus datos</h2>
            <form onSubmit={enviar} className="space-y-3">
              {error && <p role="alert" className="rounded-md border border-rs-danger/40 bg-rs-danger/10 px-3 py-2 text-sm text-rs-danger">{tr(error)}</p>}
              <div className="grid grid-cols-2 gap-3">
                <div><label className="label" htmlFor="rw_nombre">Nombre *</label><input id="rw_nombre" value={form.nombre} onChange={campo('nombre')} maxLength={60} autoComplete="given-name" className="input w-full" required /></div>
                <div><label className="label" htmlFor="rw_apellido">Apellido *</label><input id="rw_apellido" value={form.apellido} onChange={campo('apellido')} maxLength={60} autoComplete="family-name" className="input w-full" required /></div>
              </div>
              {sinWA && (
                <div>
                  <label className="label" htmlFor="rw_telefono">Teléfono *</label>
                  <input id="rw_telefono" type="tel" inputMode="tel" autoComplete="tel" value={form.telefono} onChange={campo('telefono')} maxLength={30} placeholder={tr("341 5551234")} className="input w-full" required />
                  <p className="mt-1 text-xs text-rs-muted">{tr('Con el código de área, sin 0 ni 15. Te llamamos o escribimos a este número para confirmar la reserva.')}</p>
                </div>
              )}
              {cfg.pedir_cumple && (
                <div>
                  <span className="label">{tr('Tu fecha de cumpleaños (opcional, para poder darte un regalo)')}</span>
                  <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_5.5rem] gap-2">
                    <select aria-label="Día de cumpleaños" value={form.cumple_dia} onChange={(e) => setForm((f) => ({ ...f, cumple_dia: e.target.value }))} className="input w-full"><option value="">Día</option>{Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={String(i + 1)}>{i + 1}</option>)}</select>
                    <select aria-label="Mes de cumpleaños" value={form.cumple_mes} onChange={(e) => setForm((f) => ({ ...f, cumple_mes: e.target.value }))} className="input w-full"><option value="">Mes</option>{['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'].map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}</select>
                    <select id="rw_cumple_anio" aria-label="Año de nacimiento" value={form.cumple_anio} onChange={(e) => setForm((f) => ({ ...f, cumple_anio: e.target.value }))} className="input w-full"><option value="">Año</option>{Array.from({ length: 101 }, (_, i) => new Date().getFullYear() - i).map((y) => <option key={y} value={String(y)}>{y}</option>)}</select>
                  </div>
                </div>
              )}
              <div><label className="label" htmlFor="rw_obs">Comentarios (opcional)</label><textarea id="rw_obs" value={form.observaciones} onChange={campo('observaciones')} maxLength={400} rows={2} className="input w-full" /></div>
              <AvisoLluvia slug={slug} fecha={fecha} hora={hora} personas={personas} ubicacion={ubicacion} sede={sedeId} />
              <input type="text" name="web" value={form.web} onChange={campo('web')} tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
              <div className="rounded-md bg-rs-raised/50 px-3 py-2 text-sm"><b className="capitalize">{fechaTxt(fecha)}</b> · {cuandoVista(hora)} · {personas} personas{sede && conPasoSede ? ` · ${sede.nombre}` : ''}{ubicacion ? ` · ${ubicTexto(ubicacion)}` : ''}{promoElegida ? ` · ${promoElegida.nombre}` : ''}{menuElegido ? ` · ${menuElegido.nombre}` : ''}{pideDeCarta ? ` · ${tr('Pedimos de la carta')}` : ''}{modo === 'elegir' && mesasSel.length ? ` · Mesa ${mesasSel.map((m) => m.numero).join(' + ')}` : ''}</div>
              <button disabled={enviando} className="btn btn-primary h-12 w-full text-base">{enviando ? 'Guardando…' : sinWA ? 'Reservar' : 'Reservar y enviar por WhatsApp'}</button>
              <p className="text-center text-xs text-rs-muted">{sinWA ? 'Tu reserva queda registrada y sujeta a confirmación del local.' : tr('No te pedimos el teléfono: usamos el de tu WhatsApp. La reserva se registra cuando nos mandás el mensaje.')}</p>
            </form>
          </section>
        )}
        <PieRisto logo={logoRisto} />
      </main>
    </div>
  )
}

/** Adorno del local al pie de la página (el de arriba va dentro del encabezado): fijo, de fondo y sin tapar nada. */
export function Adorno({ marca }: { marca?: Marca }) {
  if (!marca?.ornamento_url) return null
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={marca.ornamento_url} alt="" aria-hidden className="pointer-events-none fixed -bottom-16 -left-20 -z-10 w-64 rotate-180 select-none opacity-[.12] sm:w-80" />
}

/** La firma de Risto Suite: el sitio puede tener la marca del local, pero siempre se ve de quién es la herramienta. */
export function PieRisto({ logo }: { logo?: string }) {
  return (
    <p className="flex items-center justify-center gap-1.5 pt-4 text-xs text-rs-muted">
      Reservas con
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {logo && <img src={logo} alt="" width={18} height={18} className="h-[18px] w-[18px] rounded-md" />}
      <b className="font-semibold text-rs-text">Risto Suite</b>
    </p>
  )
}

export function Banner({ nombre, subtitulo, prueba, marca, variante }: { nombre: string; subtitulo: string | null; prueba: boolean; marca?: Marca; variante: Variante }) {
  const tr = (t: string) => traducir(variante, t)
  const logo = marca?.logo_url
  const videos = marca?.videos?.length ? marca.videos : null   // portada en movimiento detrás del logo
  return (
    <header className={'relative isolate overflow-hidden border-b border-rs-raised bg-rs-header px-4 text-center ' + (videos ? 'flex min-h-[min(55svh,24rem)] flex-col items-center justify-center pb-8 pt-10' : logo ? 'pb-6 pt-8' : 'pb-4 pt-6')}>
      {videos && <PortadaVideo videos={videos} poster={marca?.video_poster ?? null} />}
      {marca?.ornamento_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={marca.ornamento_url} alt="" aria-hidden className="pointer-events-none absolute -right-8 -top-4 -z-10 w-48 select-none opacity-25 sm:-right-4 sm:w-64" />
      )}
      {prueba && <span className="mb-2 inline-block rounded-full bg-rs-warn/15 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wide text-rs-warn">Sitio de prueba</span>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {logo && (marca?.logo_forma === 'libre'
        ? <img src={logo} alt="" className="mx-auto mb-3 h-28 w-auto max-w-[85%] object-contain" />
        : <img src={logo} alt="" width={96} height={96} className="mx-auto mb-3 h-24 w-24 rounded-full object-cover shadow-[0_10px_30px_-8px_rgba(0,0,0,.6)] ring-1 ring-rs-lime/30" />)}
      <h1 className={logo && marca?.logo_forma === 'libre' ? 'sr-only' : logo ? 'text-lg font-light uppercase tracking-[.28em] text-rs-lime' : 'text-2xl font-bold text-rs-lime'}>   {/* un logo libre ya trae el nombre: se lee igual, pero no se repite a la vista */}{nombre}</h1>
      {marca?.lema && <p className={'mt-1.5 text-base text-rs-text/90 ' + (marca.fuente ? 'font-medium' : 'font-serif italic')}>{marca.lema}</p>}
      <p className={'mt-1 text-sm ' + (videos ? 'text-rs-text/85 [text-shadow:0_1px_8px_rgba(0,0,0,.6)]' : 'text-rs-muted')}>{subtitulo || tr('Reservá tu mesa')}</p>
      {prueba && <p className="mx-auto mt-2 max-w-md text-xs text-rs-muted">Las reservas que se hagan en este sitio llegan al CRM marcadas como “[Sitio de prueba]”.</p>}
    </header>
  )
}
const Leyenda = ({ clase, t }: { clase: string; t: string }) => <span className="inline-flex items-center gap-1.5"><span className={'h-3 w-3 rounded border-2 ' + clase} />{t}</span>

export function PlanoWeb({ salon, mesas, sel, onTocar }: { salon: SalonWeb; mesas: MesaWeb[]; sel: string[]; onTocar: (m: MesaWeb) => void }) {
  const [vista, setVista] = useState<'mapa' | 'lista'>('mapa')   // en el celular se puede elegir entre el mapa y una lista de mesas
  const lista = mesas.filter((m) => m.tipo !== 'deco').sort((x, y) => x.numero.localeCompare(y.numero, 'es', { numeric: true }))
  const segmento = (v: 'mapa' | 'lista', t: string) => <button type="button" onClick={() => setVista(v)} aria-pressed={vista === v} className={'flex-1 rounded-md px-3 py-1 text-sm font-medium transition-colors ' + (vista === v ? 'bg-rs-lime/20 text-rs-lime' : 'text-rs-muted')}>{t}</button>
  return (
    <div>
    <div className="mb-2 flex gap-1 rounded-rs-lg border border-rs-control p-1 sm:hidden" role="group" aria-label="Cómo ver las mesas">{segmento('mapa', 'Mapa')}{segmento('lista', 'Lista')}</div>
    {vista === 'lista' && (
      <ul className="grid grid-cols-2 gap-2 sm:hidden">
        {lista.map((m) => {
          const elegida = sel.includes(m.id), libre = m.estado === 'disponible'
          return (
            <li key={m.id}><button type="button" onClick={() => onTocar(m)} aria-pressed={elegida} className={'flex min-h-[3.5rem] w-full flex-col items-start justify-center rounded-rs-lg border-2 px-3 py-2 text-left leading-tight transition ' + (m.movil ? 'border-dashed ' : '') + (elegida ? 'border-rs-lime bg-rs-lime/20 ring-2 ring-rs-lime ' : libre ? 'border-rs-ok/70 bg-rs-ok/10 ' : 'border-rs-muted/40 bg-rs-raised/40 text-rs-muted opacity-60 ')}>
              <span className="font-bold">Mesa {m.numero}</span>
              <span className="text-xs text-rs-muted"><Users className="mr-1 inline" size={11} />{rango(m)} personas</span>
              <span className="text-[11px] uppercase text-rs-muted">{elegida ? 'Elegida' : libre ? 'Disponible' : m.estado === 'ocupada' ? 'Reservada' : 'No apta'}</span>
            </button></li>
          )
        })}
      </ul>
    )}
    <div className={vista === 'lista' ? 'max-sm:hidden' : ''}>
    <PlanoZoom ancho={salon.ancho} alto={salon.alto}>
        {mesas.map((m) => {
          const base = { left: `${(m.x / salon.ancho) * 100}%`, top: `${(m.y / salon.alto) * 100}%`, width: `${(m.w / salon.ancho) * 100}%`, height: `${(m.h / salon.alto) * 100}%`, fontSize: `calc(100cqw / ${salon.ancho} * .55)` }
          if (m.tipo === 'deco') return <div key={m.id} style={base} className="absolute grid place-items-center overflow-hidden rounded border border-dashed border-rs-muted/50 bg-rs-raised/40 px-1 text-center font-semibold uppercase tracking-wide text-rs-muted">{m.numero}</div>
          const elegida = sel.includes(m.id), libre = m.estado === 'disponible'
          return (
            <CajaMesa key={m.id} mesa={m} tema={salon} style={base}><button type="button" onClick={() => onTocar(m)} aria-pressed={elegida} aria-label={`Mesa ${m.numero}, ${rango(m)} personas, ${m.movil ? 'móvil, ' : 'fija, '}${libre ? 'disponible' : m.estado === 'ocupada' ? 'no disponible, ya reservada' : 'no apta para tu grupo'}`}
              className={'absolute inset-0 flex flex-col items-center justify-center overflow-hidden border-2 leading-tight transition ' + (m.forma === 'redonda' ? 'rounded-full ' : 'rounded-lg ') + (m.movil ? 'border-dashed ' : '') +
                (elegida ? 'border-rs-lime bg-rs-lime/30 text-rs-text ring-2 ring-rs-lime ' : libre ? 'border-rs-ok/70 bg-rs-ok/15 text-rs-text hover:bg-rs-ok/25 ' : 'cursor-not-allowed border-rs-muted/40 bg-rs-raised/40 text-rs-muted opacity-60 ')}>
              <Derecho rot={m.rotacion}><span className="font-bold">{m.numero}</span>
              <span className="opacity-80" style={{ fontSize: '.68em' }}><Users className="mr-0.5 inline" size={9} />{rango(m)}</span>
              {!libre && !elegida && <span style={{ fontSize: '.58em' }} className="uppercase">{m.estado === 'ocupada' ? 'Reservada' : 'No apta'}</span>}</Derecho>
            </button></CajaMesa>
          )
        })}
    </PlanoZoom>
    </div>
    </div>
  )
}

type ItemSede = { key: string; nombre: string; activa: boolean; fija?: boolean; href?: string; onClick?: () => void; direccion?: string | null; maps_url?: string | null; mensaje?: string | null; nota?: string | null }
/** Paso "¿En qué sede?" en versión discreta y elegante, dentro de una tarjeta como los demás pasos: una fila de botones parejos con las sedes en mayúsculas espaciadas (la elegida, con borde y fondo de acento) y, debajo, su dirección y el mapa. Sin bordes ni cajas. */
function SelectorSedeSutil({ titulo, items, aviso }: { titulo: string; items: ItemSede[]; aviso?: string }) {
  const activa = items.find((i) => i.activa)
  const clase = (a: boolean) => 'flex items-center justify-center whitespace-nowrap rounded-rs border px-1 py-2.5 text-center text-[11px] uppercase tracking-[0.07em] transition ' + (a ? 'border-rs-lime/70 bg-rs-lime/10 font-semibold text-rs-lime' : 'border-rs-control text-rs-muted hover:border-rs-lime/40 hover:bg-rs-raised/40 hover:text-rs-text')
  return (
    <section className="card space-y-3 p-4">
      <h2 className="font-bold">{titulo}</h2>
      <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(5.75rem, 1fr))' }}>
        {items.map((i) => i.href
          ? <a key={i.key} href={i.href} className={clase(false)}>{i.nombre}</a>
          : i.fija
            ? <span key={i.key} aria-current="true" className={clase(true)}>{i.nombre}</span>
            : <button key={i.key} type="button" onClick={i.onClick} aria-pressed={i.activa} className={clase(i.activa)}>{i.nombre}</button>)}
      </div>
      {activa && (activa.direccion || activa.maps_url) && (
        <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-rs-muted">
          <MapPin size={12} className="shrink-0" />{activa.direccion}
          {activa.maps_url && <a href={activa.maps_url} target="_blank" rel="noopener noreferrer" className="text-rs-lime underline-offset-2 hover:underline">{activa.direccion ? '· ' : ''}Ver en el mapa</a>}
        </p>
      )}
      {activa?.nota && <p className="text-[11px] font-semibold text-rs-ok">{activa.nota}</p>}
      {aviso && <p role="status" className="text-xs text-rs-muted">{aviso}</p>}
      {activa?.mensaje && <p className="whitespace-pre-line text-xs italic text-rs-muted">{activa.mensaje}</p>}
    </section>
  )
}
