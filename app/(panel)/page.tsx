import Link from 'next/link'
import { Suspense } from 'react'
import { cookies } from 'next/headers'
import FiltrosInicio from '@/components/filtros-inicio'
import SelectorDia from '@/components/selector-dia'
import { aplicarFiltroDia, hayFiltroDia, leerFiltroDia } from '@/lib/filtro-reservas-dia'
import { COLUMNAS_COOKIE, leerColumnas } from '@/lib/columnas-reservas'
import InicioModulos from '@/components/inicio-modulos'
import { ChevronLeft, ChevronRight, Printer } from 'lucide-react'
import { AforoLista, Tile } from '@/components/dashboard-ui'
import { NuevaReservaBtn, ReservasTabla } from '@/components/reservas-ui'
import { cargarReglas, etiquetaRegla, personasPorTurno, turnoRegla, usoPorRegla } from '@/lib/aforo'
import { conMarcas, marcasDelDia, turnosLlenables } from '@/lib/aforo-llenado'
import { getContexto } from '@/lib/context'
import { fechaLarga, formatoHoraDe, hoyEn, inicioSemana, sumarDias, zonaOk } from '@/lib/fechas'
import { ESTADOS_OCUPAN, RESERVA_COLS, ocupaLugar, type EstadoReserva, type Reserva } from '@/lib/reservas'
import { cargarOpciones } from '@/lib/sedes'
import { conTurno } from '@/lib/turnos-servidor'
import { ordenTurno, textoFranja } from '@/lib/turnos-web'
import { usaAsistencia } from '@/lib/fidelidad-servidor'
import { mesasPorReserva } from '@/lib/mesas-servidor'
import { cargarConfigReservas } from '@/lib/config-reservas-servidor'

const delta = (n: number) => (n >= 0 ? `+${n}` : `${n}`)

function saludo(zona: string): string {
  const h = Number(new Intl.DateTimeFormat('es-AR', { timeZone: zonaOk(zona), hour: 'numeric', hour12: false }).format(new Date())) % 24
  return h < 6 ? 'Buenas noches' : h < 13 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches'
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ fecha?: string; q?: string; estado?: string; tipo?: string; turno?: string; ubic?: string; rrpp?: string }> }) {
  const ctx = await getContexto()
  if (!ctx.modulosActivos.reservas) return <InicioModulos nombre={ctx.nombreUsuario.split(' ')[0]} negocio={ctx.negocio.nombre} activos={ctx.modulosActivos} zona={ctx.negocio.zona_horaria} />
  const { supabase, negocio, sede } = ctx
  const op = await cargarOpciones(ctx)
  const sp = await searchParams
  const hoy = hoyEn(negocio.zona_horaria)
  const dia = sp.fecha && /^\d{4}-\d{2}-\d{2}$/.test(sp.fecha) ? sp.fecha : hoy

  // con una sede elegida (o un usuario limitado a una sede) todo se filtra por esa sede
  const porSede = <T,>(q: T): T => (sede ? (q as any).eq('sucursal_id', sede.id) : q)

  const semana = inicioSemana(dia)
  const semanaAnt = sumarDias(semana, -7)
  const finSemana = sumarDias(semana, 6)

  const [{ data: rango }, { data: delDia }, { count: pendientes }, { data: bloqueos }, { count: consultas }, reglasTodas, { count: cumplesHoy }] = await Promise.all([
    porSede(supabase.from('reservas').select('fecha, estado, cantidad_personas').eq('negocio_id', negocio.id).is('eliminado_en', null).gte('fecha', semanaAnt).lte('fecha', finSemana)),
    porSede(supabase.from('reservas').select(RESERVA_COLS).eq('negocio_id', negocio.id).is('eliminado_en', null).eq('fecha', dia).order('hora')),
    porSede(supabase.from('reservas').select('id', { count: 'exact', head: true }).eq('negocio_id', negocio.id).is('eliminado_en', null).in('estado', ['nueva', 'sin_revisar', 'en_revision']).or(`fecha.gte.${hoy},fecha.is.null`)),
    (() => {
      // los bloqueos que rigen ese día: de un solo día, con rango o sin fin
      const q = supabase.from('fechas_bloqueadas_reservas').select('id, hora_desde, hora_hasta, motivo, ubicaciones').eq('negocio_id', negocio.id).lte('fecha', dia).or(`sin_fin.eq.true,fecha_hasta.gte.${dia},and(fecha_hasta.is.null,fecha.eq.${dia})`)
      return sede ? q.or(`sucursal_id.is.null,sucursal_id.eq.${sede.id}`) : q
    })(),
    porSede(supabase.from('consultas_reclamos').select('id', { count: 'exact', head: true }).eq('negocio_id', negocio.id).eq('estado', 'pendiente')),
    cargarReglas(ctx),
    ctx.modulosActivos.cumpleanos
      ? supabase.from('clientes').select('id', { count: 'exact', head: true }).eq('negocio_id', negocio.id).eq('cumple_dia', Number(hoy.slice(8, 10))).eq('cumple_mes', Number(hoy.slice(5, 7)))
      : Promise.resolve({ count: 0 }),
  ])

  const reservasDia = conTurno((delDia ?? []) as unknown as Reserva[], op.porTurno)
  if (op.porTurno) reservasDia.sort((a, b) => ordenTurno(op.porTurno!, a.turno) - ordenTurno(op.porTurno!, b.turno))
  const activas = reservasDia.filter(ocupaLugar)
  const personasDia = activas.reduce((s, r) => s + (r.cantidad_personas ?? 0), 0)
  const conAsistencia = ctx.modulosActivos.asistencia ? reservasDia.filter((r) => r.asistencia_personas) : []
  const vinieron = conAsistencia.reduce((s, r) => s + (r.asistencia_personas ?? 0), 0)

  const filas = rango ?? []
  const contar = (desde: string, hasta: string) => filas.filter((f) => f.fecha! >= desde && f.fecha! <= hasta && ESTADOS_OCUPAN.includes(f.estado as EstadoReserva))
  const ayer = contar(sumarDias(dia, -1), sumarDias(dia, -1)).length
  const semanaActual = contar(semana, finSemana)
  const semanaPrevia = contar(semanaAnt, sumarDias(semana, -1))
  const personasSemana = semanaActual.reduce((s, f) => s + (f.cantidad_personas ?? 0), 0)

  // Aforo: reglas que corresponden a lo que el usuario está viendo (sede elegida + las generales)
  const reglas = reglasTodas.filter((g) => !sede || !g.sucursal_id || g.sucursal_id === sede.id)
  const [uso, totalesTurno] = reglas.length ? await Promise.all([usoPorRegla(ctx, dia, reglas), personasPorTurno(ctx, dia, reglas, sede?.id)]) : [[], {} as Record<string, { total: number; confirmadas: number }>]
  // Se agrupa por turno (franja horaria, en orden del día; "Todo el día" primero) y dentro de cada turno se separa por ubicación
  const nombreSede = (id: string) => ctx.sedesTodas.find((x) => x.id === id)?.nombre ?? '—'
  const filasAforo = uso
    .map((u) => ({ etiqueta: u.etiqueta, detalle: etiquetaRegla(u, nombreSede, false), turno: turnoRegla(u, op.porTurno, formatoHoraDe(negocio.zona_horaria)), ordenTurno: u.hora_desde ?? '', usado: u.usado, confirmado: u.confirmado, maximo: u.maximo }))
    .sort((a, b) => a.ordenTurno.localeCompare(b.ordenTurno) || a.turno.localeCompare(b.turno) || a.detalle.localeCompare(b.detalle, 'es'))

  const alertaAforo = (await cargarConfigReservas(ctx)).alerta_aforo_pct
  // «Llenar el aforo» a mano (solo La Surfera por ahora: negocios con la bandera llenar_aforo): un botón por turno, de hoy en adelante
  const llenarOn = ctx.negocio.modulos?.llenar_aforo === true && ctx.puedeEscribir && reglas.length > 0
  const turnosMarcables = ctx.negocio.modulos?.llenar_aforo === true && reglas.length > 0 ? conMarcas(turnosLlenables(reglas, dia, op.porTurno, formatoHoraDe(negocio.zona_horaria)), await marcasDelDia(ctx, dia)) : []
  const alertas: { texto: string; tono: 'warn' | 'danger' }[] = []
  for (const b of bloqueos ?? []) {
    alertas.push({ tono: 'warn', texto: `Fecha bloqueada${b.ubicaciones?.length ? ` en ${b.ubicaciones.join(', ')}` : ''}${b.hora_desde ? ` (${textoFranja(op.porTurno, b.hora_desde, b.hora_hasta, false, formatoHoraDe(negocio.zona_horaria))})` : ''}${b.motivo ? `: ${b.motivo}` : ''}` })
  }
  for (const f of filasAforo) {
    const pct = Math.round((f.usado / f.maximo) * 100)
    if (pct >= alertaAforo) alertas.push({ tono: 'danger', texto: `Aforo ${f.etiqueta}: ${pct}% (${f.usado} de ${f.maximo} personas)` })
  }
  for (const t of turnosMarcables) if (t.marcaId) alertas.push({ tono: 'danger', texto: `${t.titulo}: aforo marcado como completo a mano — el sitio y el bot no aceptan más reservas` })
  const sinConfirmar = reservasDia.filter((r) => ['nueva', 'sin_revisar', 'en_revision'].includes(r.estado)).length
  if (sinConfirmar) alertas.push({ tono: 'warn', texto: `${sinConfirmar} reserva${sinConfirmar > 1 ? 's' : ''} de este día sin confirmar` })
  if (dia === hoy && cumplesHoy) alertas.push({ tono: 'warn', texto: `${cumplesHoy} cumpleaños hoy — mirá la pestaña Cumpleaños para asignar el regalo` })
  if (consultas) alertas.push({ tono: 'warn', texto: `${consultas} consulta${consultas > 1 ? 's' : ''} pendiente${consultas > 1 ? 's' : ''} de respuesta` })

  const primerNombre = ctx.nombreUsuario.split(' ')[0]

  // Búsqueda y filtros de la lista del día (solo recortan la tabla; los totales, el aforo y las alertas siguen siendo los del día completo)
  const filtro = leerFiltroDia(sp)
  const filtrando = hayFiltroDia(filtro)
  const reservasVista = filtrando ? aplicarFiltroDia(reservasDia, filtro) : reservasDia
  const conteosEstado: Record<string, number> = {}
  for (const r of reservasDia) conteosEstado[r.estado] = (conteosEstado[r.estado] ?? 0) + 1
  const turnosDelDia = [...new Set(reservasDia.map((r) => r.turno).filter(Boolean) as string[])]
  const tiposDelDia = [...new Set([...op.tipos, ...reservasDia.map((r) => r.tipo_reserva).filter(Boolean) as string[]])]
  const ubicacionesDelDia = [...new Set([...op.ubicaciones.map((u) => u.nombre), ...reservasDia.map((r) => r.ubicacion).filter(Boolean) as string[]])].sort()
  const rrppAnteriores = op.rrpp ? (((await supabase.rpc('rrpp_usados', { p_negocio: negocio.id })).data ?? []) as string[]).filter((x) => !op.rrpp!.includes(x)) : []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="animate-fade-up">
          <p className="text-xl font-bold sm:text-2xl">{saludo(negocio.zona_horaria)}, <span className="text-rs-lime">{primerNombre}</span></p>
          <p className="text-sm text-rs-muted">{ctx.negocio.nombre}{sede ? ` · ${sede.nombre}` : ''}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dia !== hoy && <Link href="/" className="btn btn-sm">Ir a hoy</Link>}
          <Link href={`/?fecha=${sumarDias(dia, -1)}`} className="btn h-9 w-9 px-0" aria-label="Día anterior"><ChevronLeft size={16} /></Link>
          <SelectorDia dia={dia} texto={fechaLarga(dia)} />
          <Link href={`/?fecha=${sumarDias(dia, 1)}`} className="btn h-9 w-9 px-0" aria-label="Día siguiente"><ChevronRight size={16} /></Link>
          <a href={`/imprimir/reservas?fecha=${dia}&auto=1`} target="_blank" rel="noopener noreferrer" className="btn btn-sm" title="Hoja con las reservas de este día para imprimir o guardar como PDF"><Printer size={14} />Imprimir / PDF</a>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Tile i={0} valor={activas.length} etiqueta="Reservas hoy" color="text-rs-text" sub={`${delta(activas.length - ayer)} vs ayer`} subColor={activas.length - ayer >= 0 ? 'text-rs-ok' : 'text-rs-danger'} />
        <Tile i={1} valor={personasDia} etiqueta="Personas hoy" color="text-rs-lime" sub={`${personasSemana} esta semana`} />
        <Tile i={2} valor={pendientes ?? 0} etiqueta="Pendientes" color="text-rs-ok" sub={pendientes ? 'Por confirmar' : 'Al día'} />
        <Tile i={3} valor={semanaActual.length} etiqueta="Reservas semana" color="text-rs-lav" sub={`${delta(semanaActual.length - semanaPrevia.length)} vs semana ant.`} subColor={semanaActual.length - semanaPrevia.length >= 0 ? 'text-rs-ok' : 'text-rs-danger'} />
      </div>

      {filasAforo.length > 0 && <AforoLista filas={filasAforo} alerta={alertaAforo} totales={totalesTurno} llenar={llenarOn && dia >= hoy && turnosMarcables.length > 0 ? { fecha: dia, turnos: turnosMarcables.map((t) => ({ titulo: t.titulo, desde: t.desde, hasta: t.hasta, marcaId: t.marcaId })) } : undefined} />}

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="card-title">Reservas de {dia === hoy ? 'hoy' : fechaLarga(dia)}</h2>
          <div className="flex items-center gap-3">
            <span className="text-xs text-rs-muted/80">{reservasDia.length} reserva{reservasDia.length === 1 ? '' : 's'}{conAsistencia.length > 0 && ` · vinieron ${vinieron} persona${vinieron === 1 ? '' : 's'} en ${conAsistencia.length}`}</span>
            {ctx.puedeEscribir && <NuevaReservaBtn fechaDefault={dia} op={op} />}
          </div>
        </div>
        {reservasDia.length > 0 && (
          <div className="mb-3">
            <Suspense><FiltrosInicio conteos={conteosEstado} tipos={tiposDelDia} etiquetasTipo={op.tiposEtiquetas} ubicaciones={ubicacionesDelDia} turnos={turnosDelDia} rrpps={op.rrpp ? { lista: op.rrpp, anteriores: rrppAnteriores } : null} total={reservasDia.length} visibles={reservasVista.length} /></Suspense>
          </div>
        )}
        <ReservasTabla reservas={reservasVista} puedeEscribir={ctx.puedeEscribir} op={op} asistencia={await usaAsistencia(ctx)} registro={ctx.modulosActivos.asistencia ? { conMesa: !ctx.modulosActivos.mesas } : undefined} columnas={leerColumnas((await cookies()).get(COLUMNAS_COOKIE)?.value)} mesas={await mesasPorReserva(ctx, reservasVista.map((r) => r.id))} vacio={filtrando && reservasDia.length > 0 ? 'Ninguna reserva del día coincide con la búsqueda o los filtros' : dia === hoy ? 'No hay reservas para hoy' : 'No hay reservas para este día'} />
      </section>

      <section>
        <h2 className="card-title mb-3">Alertas activas — {dia === hoy ? 'hoy' : fechaLarga(dia)}</h2>
        {alertas.length === 0 ? (
          <div className="animate-fade-up rounded-rs-lg border border-rs-ok/30 bg-rs-ok/10 px-4 py-3 text-sm text-rs-ok">Todo al día — sin alertas activas para {dia === hoy ? 'hoy' : 'este día'}.</div>
        ) : (
          <ul className="space-y-2">
            {alertas.map((a, i) => (
              <li key={i} className={'reveal rounded-rs-lg border px-4 py-3 text-sm ' + (a.tono === 'danger' ? 'border-rs-danger/30 bg-rs-danger/10 text-rs-danger' : 'border-rs-warn/30 bg-rs-warn/10 text-rs-warn')} style={{ ['--i' as string]: i }}>{a.texto}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
