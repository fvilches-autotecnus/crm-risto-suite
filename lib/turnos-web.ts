import { horaFmt, type FormatoHora } from '@/lib/fechas'

/**
 * Turnos del sitio de reservas: grupos de horarios con nombre (Desayuno, Almuerzo, Cena…) que el sitio muestra con separadores,
 * con un corte propio opcional (el turno entero se cierra junto) y el mensaje que se ve cuando ya cerró.
 * Se guardan en reservas_web_config.turnos (negocio) y reservas_web_sedes.turnos (sede).
 */
export type CorteTurno = { tipo: 'horas'; horas: number } | { tipo: 'hora'; hora: string }
export interface TurnoWeb { nombre: string; horas: string[]; /** El cliente elige solo el turno y no ve horarios (migración 0125); el turno conserva sus horarios por detrás. */ sin_hora?: boolean; /** Días de la semana (0 = domingo … 6 = sábado); null = todos. */ dias: number[] | null; /** Claves de los tipos de reserva para los que rige el turno (ej. "show"); null = todos los tipos. */ tipos: string[] | null; corte: CorteTurno | null; mensaje: string | null; /** Período en que rige (AAAA-MM-DD, cualquiera de los dos opcional; migración 0127). Sin período rige siempre. */ desde?: string; hasta?: string }
/** Lo que devuelve el sitio para cada turno del día. */
export interface TurnoPublico { nombre: string; horas: string[]; cerrado: boolean; mensaje: string; /** El cliente elige solo el turno: no se le muestran los horarios. */ sin_hora?: boolean }

/** Lo que se le muestra al cliente como "cuándo": el nombre del turno si es un turno sin hora y, si no, el horario. */
export function cuandoTexto(hora: string, slots: { hora: string; turno?: string }[] | null | undefined, turnos: TurnoPublico[] | null | undefined): string {
  const t = slots?.find((s) => s.hora === hora)?.turno
  return t && turnos?.some((x) => x.nombre === t && x.sin_hora) ? t : hora
}

export const MENSAJE_CORTE_DEFECTO = 'Sujeto a disponibilidad, por orden de llegada'
export const MAX_TURNOS = 16
const ISO = /^\d{4}-\d{2}-\d{2}$/
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/
const normalizarHora = (h: string) => (/^\d{1,2}:\d{2}$/.test(h) ? h.padStart(5, '0') : h)

/** Lo que llega de la pantalla (JSON con los turnos tal como se escribieron) → turnos validados, o el motivo por el que no sirven. */
export function leerTurnos(raw: unknown): { ok: true; turnos: TurnoWeb[] } | { ok: false; error: string } {
  let v: unknown = raw
  if (typeof raw === 'string') { if (!raw.trim()) return { ok: true, turnos: [] }; try { v = JSON.parse(raw) } catch { return { ok: false, error: 'Los turnos no se pudieron leer' } } }
  if (!Array.isArray(v)) return { ok: false, error: 'Los turnos no son válidos' }
  if (v.length > MAX_TURNOS) return { ok: false, error: `Hasta ${MAX_TURNOS} turnos` }
  const turnos: TurnoWeb[] = []
  for (const [i, t] of v.entries()) {
    const o = (t ?? {}) as Record<string, unknown>
    const nombre = String(o.nombre ?? '').trim().replace(/\s+/g, ' ')
    if (!nombre) return { ok: false, error: `Al turno ${i + 1} le falta el nombre` }
    if (nombre.length > 30) return { ok: false, error: `El nombre del turno “${nombre.slice(0, 20)}…” es muy largo (máximo 30 letras)` }
    const horasCrudas = Array.isArray(o.horas) ? o.horas.map(String) : String(o.horas ?? '').split(/[\s,;]+/)
    const horas = [...new Set(horasCrudas.map((h) => h.trim()).filter(Boolean).map(normalizarHora))].sort()
    if (horas.length === 0) return { ok: false, error: `El turno “${nombre}” necesita al menos un horario` }
    if (horas.some((h) => !HORA.test(h))) return { ok: false, error: `Los horarios de “${nombre}” van como 13:00, 21:30 (separados por coma)` }
    if (horas.length > 24) return { ok: false, error: `“${nombre}”: hasta 24 horarios` }
    const dias = Array.isArray(o.dias) ? [...new Set(o.dias.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : []
    const desde = String(o.desde ?? '').trim(), hasta = String(o.hasta ?? '').trim()
    if (desde && !ISO.test(desde)) return { ok: false, error: `La fecha “desde” del turno “${nombre}” no es válida` }
    if (hasta && !ISO.test(hasta)) return { ok: false, error: `La fecha “hasta” del turno “${nombre}” no es válida` }
    if (desde && hasta && desde > hasta) return { ok: false, error: `En el turno “${nombre}” la fecha “hasta” es anterior a “desde”` }
    const actual = { nombre, horas, dias: dias.length > 0 && dias.length < 7 ? dias : null, desde: desde || undefined, hasta: hasta || undefined }
    for (const otro of turnos) {
      if (!rigenJuntos(otro, actual)) continue   // no coinciden ningún día: pueden repetir nombre y horarios
      if (otro.nombre.toLowerCase() === nombre.toLowerCase()) {
        // mismo nombre y mismo día: solo vale si uno es la programación especial (con período) del otro (sin período)
        if (!!(otro.desde || otro.hasta) === !!(desde || hasta)) return { ok: false, error: `Hay dos turnos que se llaman “${nombre}” y rigen el mismo día: distinguilos por los días o por el período (el que tiene período reemplaza al otro)` }
        continue
      }
      const h = horas.find((x) => otro.horas.includes(x))
      if (h) return { ok: false, error: `El horario ${h} está en dos turnos (“${otro.nombre}” y “${nombre}”) que rigen el mismo día` }
    }
    let corte: CorteTurno | null = null
    const c = o.corte as Record<string, unknown> | null | undefined
    if (c && typeof c === 'object' && c.tipo) {
      if (c.tipo === 'horas') {
        const horasCorte = typeof c.horas === 'string' && c.horas.trim() === '' ? NaN : Number(typeof c.horas === 'string' ? c.horas.replace(',', '.') : c.horas)
        if (!Number.isFinite(horasCorte) || horasCorte < 0 || horasCorte > 72 || Math.round(horasCorte * 2) !== horasCorte * 2) return { ok: false, error: `El corte de “${nombre}” va de 0 a 72 horas (puede ser 0,5, 1, 1,5…)` }
        corte = { tipo: 'horas', horas: horasCorte }
      } else if (c.tipo === 'hora') {
        const hora = normalizarHora(String(c.hora ?? '').trim())
        if (!HORA.test(hora)) return { ok: false, error: `La hora de corte de “${nombre}” va como 18:00` }
        corte = { tipo: 'hora', hora }
      } else return { ok: false, error: `El corte de “${nombre}” no es válido` }
    }
    const mensaje = String(o.mensaje ?? '').trim()
    if (mensaje.length > 120) return { ok: false, error: `El mensaje de “${nombre}” puede tener hasta 120 letras` }
    const tipos = Array.isArray(o.tipos) ? [...new Set(o.tipos.map((x) => String(x).trim().toLowerCase()).filter((x) => /^[a-z0-9_-]{1,40}$/.test(x)))] : []
    turnos.push({ nombre, horas, dias: dias.length > 0 && dias.length < 7 ? dias : null, tipos: tipos.length > 0 ? tipos : null, corte, mensaje: mensaje || null, ...(o.sin_hora === true ? { sin_hora: true } : {}), ...(desde ? { desde } : {}), ...(hasta ? { hasta } : {}) })
  }
  return { ok: true, turnos }
}

/** ¿Los dos turnos pueden regir el mismo día? Coinciden si comparten algún día de la semana (sin días = todos) y sus períodos se tocan (sin período = siempre). */
export function rigenJuntos(a: Pick<TurnoWeb, 'dias' | 'desde' | 'hasta'>, b: Pick<TurnoWeb, 'dias' | 'desde' | 'hasta'>): boolean {
  const comparten = !a.dias || !b.dias || a.dias.some((d) => b.dias!.includes(d))
  const seTocan = (a.desde ?? '0000-00-00') <= (b.hasta ?? '9999-99-99') && (b.desde ?? '0000-00-00') <= (a.hasta ?? '9999-99-99')
  return comparten && seTocan
}

/** ¿Rige el turno ese día (AAAA-MM-DD)? Mismo criterio que app.turnos_del_dia, sin la regla de reemplazo. */
export const turnoRigeEn = (t: Pick<TurnoWeb, 'dias' | 'desde' | 'hasta'>, fecha: string) =>
  (!t.dias || t.dias.includes(new Date(fecha + 'T12:00:00Z').getUTCDay())) && (!t.desde || fecha >= t.desde) && (!t.hasta || fecha <= t.hasta)

/**
 * Los turnos que se ofrecen ese día: los que rigen y, si hay uno con período y otro sin período con el mismo nombre, solo el que tiene período
 * (la programación especial reemplaza a la convencional). Igual que app.turnos_del_dia en la base.
 */
export function turnosDelDia<T extends Pick<TurnoWeb, 'nombre' | 'dias' | 'desde' | 'hasta'>>(turnos: T[], fecha: string): T[] {
  const rigen = turnos.filter((t) => turnoRigeEn(t, fecha))
  const conPeriodo = (t: T) => !!(t.desde || t.hasta)
  return rigen.filter((t) => conPeriodo(t) || !rigen.some((o) => conPeriodo(o) && o.nombre.toLowerCase() === t.nombre.toLowerCase()))
}

/**
 * A qué turno pertenece una reserva ya cargada (para filtrar la lista): por su horario y, si no tiene hora, por el turno que traía anotado.
 * Un horario que no está en ningún turno (reserva manual) va al turno más cercano. Devuelve el nombre en mayúsculas.
 */
export function turnoDeReserva(turnos: TurnoWeb[], r: { fecha: string | null; hora: string | null; tipo_reserva: string | null; turno_origen?: string | null }): string | null {
  const hora = r.hora?.slice(0, 5)
  if (!hora) return r.turno_origen?.trim().toUpperCase() || null
  const delDia = r.fecha ? turnosDelDia(turnos, r.fecha) : []
  const base = delDia.length ? delDia : turnos
  const delTipo = base.filter((t) => !t.tipos || (!!r.tipo_reserva && t.tipos.includes(r.tipo_reserva)))
  const cercano = (lista: TurnoWeb[]) => {
    let nombre: string | null = null, distancia = Infinity
    for (const t of lista) for (const h of t.horas) {
      const d = distanciaHoras(hora, h)
      if (d < distancia) { distancia = d; nombre = t.nombre }
    }
    return { nombre, distancia }
  }
  // el día y el tipo solo desempatan entre turnos parecidos: un almuerzo no pasa a ser cena porque ese día solo esté armada la cena
  const propio = cercano(delTipo.length ? delTipo : base), general = cercano(turnos)
  return (propio.distancia - general.distancia > 180 ? general : propio).nombre?.toUpperCase() ?? null
}

/** Minutos entre dos horarios HH:MM, dando la vuelta al reloj (00:30 queda cerca de las 23:30). */
function distanciaHoras(a: string, b: string): number {
  const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))
  const d = Math.abs(minutos(a) - minutos(b))
  return Math.min(d, 1440 - d)
}

/** Turno que se elige al cargar una reserva en un negocio que no trabaja con horarios: su nombre y la hora que se guarda por detrás. */
export interface TurnoElegible { nombre: string; hora: string }

/**
 * Los turnos de un negocio que trabaja por turno (todos sus turnos están marcados "sin hora"); null si usa horarios.
 * En esos negocios el panel muestra y pide el turno en lugar de la hora.
 */
export function turnosSinHora(turnos: TurnoWeb[]): TurnoElegible[] | null {
  if (!turnos.length || !turnos.every((t) => t.sin_hora)) return null
  const porNombre = new Map<string, TurnoElegible>()
  for (const t of [...turnos].sort((a, b) => a.horas[0].localeCompare(b.horas[0]))) {
    const clave = t.nombre.toUpperCase()
    if (!porNombre.has(clave)) porNombre.set(clave, { nombre: clave.charAt(0) + clave.slice(1).toLowerCase(), hora: t.horas[0] })
  }
  return [...porNombre.values()]
}

/** El turno de una reserva: por su hora (la más cercana) y, si no tiene, por lo anotado al importarla. */
export function turnoDe(turnos: TurnoElegible[], r: { hora?: string | null; turno_origen?: string | null }): string | null {
  const hora = r.hora?.slice(0, 5)
  if (!hora) {
    const anotado = r.turno_origen?.trim()
    return anotado ? turnos.find((t) => t.nombre.toUpperCase() === anotado.toUpperCase())?.nombre ?? anotado : null
  }
  return turnos.reduce((mejor, t) => (distanciaHoras(hora, t.hora) < distanciaHoras(hora, mejor.hora) ? t : mejor), turnos[0])?.nombre ?? null
}

/** La hora con la que cuenta una reserva: la suya o, si no tiene, la del turno que traía anotado (las importadas de una planilla). */
export function horaDeTurno(turnos: TurnoElegible[] | null | undefined, r: { hora?: string | null; turno_origen?: string | null }): string | null {
  if (r.hora || !turnos) return r.hora ?? null
  const anotado = r.turno_origen?.trim().toUpperCase()
  return turnos.find((t) => t.nombre.toUpperCase() === anotado)?.hora ?? null
}

/** Los turnos que caen dentro de una franja horaria ("Almuerzo", "Almuerzo y Cena"); null si no cae ninguno. */
export function turnosDeFranja(turnos: TurnoElegible[], desde: string | null, hasta: string | null, incluyeHasta = false): string | null {
  if (!desde || !hasta) return null
  const d = desde.slice(0, 5), h = hasta.slice(0, 5)
  const antesDelFin = (x: string) => x < h || (incluyeHasta && x === h)
  const dentro = turnos.filter((t) => (d <= h ? t.hora >= d && antesDelFin(t.hora) : t.hora >= d || antesDelFin(t.hora)))
  return dentro.length ? dentro.map((t) => t.nombre).join(' y ') : null
}

/** Una franja como se muestra: el turno en los negocios sin horarios y, si no, "20:00–22:00". null = todo el día. */
export function textoFranja(porTurno: TurnoElegible[] | null | undefined, desde: string | null, hasta: string | null, incluyeHasta = false, formato: FormatoHora = '24'): string | null {
  if (!desde || !hasta) return null
  return (porTurno && turnosDeFranja(porTurno, desde, hasta, incluyeHasta)) || `${horaFmt(desde, formato)}–${horaFmt(hasta, formato)}`
}

/** Para ordenar por turno (almuerzo antes que cena; lo que no tiene turno, al final). */
export const ordenTurno = (turnos: TurnoElegible[], turno: string | null | undefined) => {
  const i = turnos.findIndex((t) => t.nombre === turno)
  return i < 0 ? turnos.length : i
}

/** Los turnos guardados, leídos con tolerancia (lo que salga mal formado se ignora): para mostrarlos al editar. */
export function turnosGuardados(raw: unknown): TurnoWeb[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((t) => {
    const r = leerTurnos([t])
    return r.ok ? r.turnos : []
  })
}

/**
 * Cambia lo que ofrece un turno entre dos fechas: parte de lo que ya rige esos días (el convencional o una programación especial anterior), suma y saca tipos
 * y lo deja como programación especial con "desde" y "hasta". Una programación especial anterior del mismo turno que se cruza se recorta (o se parte en dos).
 * `todos` = claves de todos los tipos activos (un turno sin lista de tipos ofrece todos). Si quedan todos, la lista queda vacía (= todos, también los que se agreguen después).
 */
export function aplicarCambioTurno(turnos: TurnoWeb[], nombre: string, desde: string, hasta: string, activar: string[], quitar: string[], todos: string[]): { ok: true; turnos: TurnoWeb[] } | { ok: false; error: string } {
  const k = nombre.trim().toLowerCase()
  const sumar = (f: string, n: number) => new Date(Date.parse(f + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
  const fuentes: TurnoWeb[] = []
  for (let f = desde; f <= hasta; f = sumar(f, 1)) for (const t of turnosDelDia(turnos, f)) if (t.nombre.toLowerCase() === k && !fuentes.includes(t)) fuentes.push(t)
  if (fuentes.length === 0) return { ok: false, error: `El turno “${nombre}” no rige en esas fechas` }
  const nuevos: TurnoWeb[] = []
  for (const s of fuentes) {
    const lista = [...new Set([...(s.tipos ?? todos), ...activar])].filter((t) => !quitar.includes(t))
    if (lista.length === 0) return { ok: false, error: `No podés sacar todos los tipos de “${nombre}”: si querés cerrarlo, marcá “No se ofrece este turno en estas fechas”` }
    nuevos.push({ ...s, tipos: todos.length > 0 && todos.every((t) => lista.includes(t)) ? null : lista, desde, hasta })
  }
  const resultado: TurnoWeb[] = []
  let ultimo = -1
  for (const t of turnos) {
    const mismo = t.nombre.toLowerCase() === k
    const cruza = mismo && (t.desde || t.hasta) && (t.desde ?? '0000-00-00') <= hasta && (t.hasta ?? '9999-99-99') >= desde
    if (!cruza) { resultado.push(t); if (mismo) ultimo = resultado.length - 1; continue }
    if (!t.desde || t.desde < desde) { resultado.push({ ...t, hasta: sumar(desde, -1) }); ultimo = resultado.length - 1 }
    if (!t.hasta || t.hasta > hasta) { resultado.push({ ...t, desde: sumar(hasta, 1) }); ultimo = resultado.length - 1 }
  }
  resultado.splice(ultimo + 1, 0, ...nuevos)   // junto al resto de ese turno: el sitio muestra los turnos en el orden en que están
  return { ok: true, turnos: resultado }
}
