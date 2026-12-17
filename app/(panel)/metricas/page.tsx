import Link from 'next/link'
import { redirect } from 'next/navigation'
import { BarChart3, Scale } from 'lucide-react'
import { BarraApilada, BarrasHorizontales, GraficoColumnas, GraficoColumnasDobles, GraficoLinea, GraficoLineaDoble, TarjetaGrafico } from '@/components/charts'
import { Tile } from '@/components/dashboard-ui'
import PrediccionDemanda from '@/components/prediccion-demanda'
import MonitorTipos from '@/components/monitor-tipos'
import CuadroOrigen from '@/components/cuadro-origen'
import { cargarTiposReserva } from '@/lib/config-reservas-servidor'
import ResumenIA from '@/components/resumen-ia'
import PreguntaIA from '@/components/pregunta-ia'
import { CUPOS, restantesHoy } from '@/lib/ia-cupo'
import SelectorPeriodo from '@/components/selector-periodo'
import { resumirMetricas } from '../ia-actions'
import { getContexto } from '@/lib/context'
import { fechaCorta, hoyEn, sumarDias } from '@/lib/fechas'
import { agrupacionAuto, serieEvolucion, type Agrupacion } from '@/lib/metricas'
import { cargarPedidos, cargarReservas, diasEntre } from '@/lib/metricas-datos'
import { cargarPrediccion } from '@/lib/prediccion-datos'
import { dinero, labelEstadoPedido, labelPago, labelTipo } from '@/lib/pedidos'
import { labelEstado } from '@/lib/reservas'
import TelefonoWA from '@/components/telefono-wa'

const COLOR_ESTADO: Record<string, string> = { nueva: '#a5b4fc', sin_revisar: '#7dd3fc', en_revision: '#f0abfc', confirmada: '#5ecc6e', pendiente_pago: '#f5b942', revisar_pago: '#ffb86b', cancelada: '#f0706b', no_show: '#7a9050' }
const DIAS_VALIDOS = [7, 14, 30, 90, 180]

type Medida = 'ambas' | 'reservas' | 'personas'   // qué se grafica en Reservas: las dos cosas juntas, solo reservas o solo personas
type Ctx = Awaited<ReturnType<typeof getContexto>>
interface Periodo { ctx: Ctx; dias: number; hoy: string; desde: string; modo: Agrupacion; nombreModo: string; rotulo: string; medida: Medida }

export default async function MetricasPage({ searchParams }: { searchParams: Promise<{ dias?: string; agrupar?: string; seccion?: string; desde?: string; hasta?: string; medida?: string }> }) {
  const ctx = await getContexto()
  if (!ctx.modulosActivos.metricas) redirect('/')
  const { negocio, sede } = ctx
  const sp = await searchParams
  const hoyReal = hoyEn(negocio.zona_horaria)
  // Período: los últimos N días, o un rango de fechas elegido (hasta 1 año; el final no puede ser futuro)
  const FECHA = /^\d{4}-\d{2}-\d{2}$/
  const rango = FECHA.test(sp.desde ?? '') && FECHA.test(sp.hasta ?? '') && sp.desde! <= sp.hasta! && sp.hasta! <= hoyReal && diasEntre(sp.desde!, sp.hasta!) <= 366
  const hoy = rango ? sp.hasta! : hoyReal   // "hoy" = último día del período
  const desde = rango ? sp.desde! : sumarDias(hoyReal, -((DIAS_VALIDOS.includes(Number(sp.dias)) ? Number(sp.dias) : 30) - 1))
  const dias = rango ? diasEntre(desde, hoy) : DIAS_VALIDOS.includes(Number(sp.dias)) ? Number(sp.dias) : 30
  const rotulo = rango ? `del ${fechaCorta(desde)} al ${fechaCorta(hoy)}` : `últimos ${dias} días`
  const agrupar = ['dia', 'semana', 'mes'].includes(sp.agrupar ?? '') ? sp.agrupar! : 'auto'
  const modo: Agrupacion = agrupar === 'auto' ? agrupacionAuto(dias) : (agrupar as Agrupacion)
  const nombreModo = modo === 'dia' ? 'por día' : modo === 'semana' ? 'por semana' : 'por mes'
  // Un local puede tener reservas, pedidos o las dos cosas: se muestra lo que usa (con pestañas si usa las dos)
  const hayReservas = ctx.modulosActivos.reservas, hayPedidos = ctx.modulosActivos.pedidos
  const seccion = sp.seccion === 'pedidos' && hayPedidos ? 'pedidos' : sp.seccion === 'reservas' && hayReservas ? 'reservas' : hayReservas ? 'reservas' : 'pedidos'
  // En reservas se puede ver por cantidad de reservas o por cantidad de personas (50 personas en una reserva no es lo mismo que 10 reservas de 2)
  const medida: Medida = sp.medida === 'reservas' || sp.medida === 'personas' ? sp.medida : 'ambas'
  const periodo: Periodo = { ctx, dias, hoy, desde, modo, nombreModo, rotulo, medida }
  const hrefSeccion = (s: string) => `/metricas?${new URLSearchParams({ seccion: s, ...(rango ? { desde, hasta: hoy } : { dias: String(dias) }), ...(agrupar !== 'auto' ? { agrupar } : {}), ...(s === 'reservas' && medida !== 'ambas' ? { medida } : {}) }).toString()}`

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="animate-fade-up">
          <h1 className="flex items-center gap-2 text-xl font-bold sm:text-2xl"><BarChart3 className="text-rs-lime" size={22} />Métricas</h1>
          <p className="text-sm text-rs-muted">{negocio.nombre}{sede ? ` · ${sede.nombre}` : ''} · {fechaCorta(desde)} al {fechaCorta(hoy)}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {ctx.esSuperadmin && <Link href="/comparar" className="btn"><Scale size={15} />Comparar negocios o sedes</Link>}
          <SelectorPeriodo dias={dias} agrupar={agrupar} seccion={seccion} desde={rango ? desde : undefined} hasta={rango ? hoy : undefined} hoy={hoyReal} medida={seccion === 'reservas' ? medida : undefined} />
          {(hayReservas || hayPedidos) && <ResumenIA key={`${seccion}|${desde}|${hoy}`} titulo={`Resumen de ${seccion} con IA`} pista={`Resume las métricas de ${seccion} del período que estás viendo y las compara con el período anterior`} generar={resumirMetricas.bind(null, { desde, hasta: hoy, seccion: seccion as 'reservas' | 'pedidos' })} />}
        </div>
      </div>

      {ctx.puedeAdministrar && <PreguntaIA restantesIniciales={await restantesHoy(negocio.id, 'pregunta')} tope={CUPOS.pregunta} />}

      {hayReservas && hayPedidos && (
        <nav aria-label="Qué métricas ver" className="flex gap-2">
          {[['reservas', 'Reservas'], ['pedidos', 'Pedidos']].map(([s, l]) => (
            <Link key={s} href={hrefSeccion(s)} aria-current={seccion === s ? 'page' : undefined} className={'inline-flex h-9 items-center rounded-full border px-4 text-sm font-semibold transition ' + (seccion === s ? 'border-rs-lime/70 bg-rs-lime/15 text-rs-lime' : 'border-rs-control text-rs-muted hover:border-rs-lime/40 hover:text-rs-text')}>{l}</Link>
          ))}
        </nav>
      )}

      {!hayReservas && !hayPedidos ? (
        <p className="card p-6 text-sm text-rs-muted">Las métricas se calculan con las reservas y los pedidos. Este negocio no tiene ninguno de los dos módulos encendidos.</p>
      ) : seccion === 'pedidos' ? <MetricasDePedidos p={periodo} /> : <MetricasDeReservas p={periodo} />}
    </div>
  )
}

async function MetricasDeReservas({ p }: { p: Periodo }) {
  const { ctx, dias, hoy, desde, modo, nombreModo, rotulo, medida } = p
  const { supabase, negocio, sede } = ctx
  const m = await cargarReservas(ctx, desde, hoy)
  // "Reservas y personas" (por defecto): la evolución y los días más fuertes muestran las dos series en el mismo gráfico.
  // "Solo personas": todo suma personas. Estado y sede usan una sola medida (reservas, salvo en "Solo personas"). Los horarios son siempre por reservas.
  const ambas = medida === 'ambas'
  const verPersonas = medida === 'personas'
  const g = verPersonas ? m.personas : m
  const unidad = verPersonas ? 'personas' : 'reservas'
  const Unidad = verPersonas ? 'Personas' : 'Reservas'
  const serie = serieEvolucion(g.porDia, modo)
  const serieP = serieEvolucion(m.personas.porDia, modo)
  const colSerie = modo === 'dia' ? 'Día' : modo === 'semana' ? 'Semana' : 'Mes'

  const { data: top } = m.topRecurrentes.length
    ? await supabase.from('clientes').select('id, nombre, telefono').in('id', m.topRecurrentes.map((t) => t.cliente_id))
    : { data: [] as { id: string; nombre: string; telefono: string | null }[] }
  const cliente = new Map((top ?? []).map((c) => [c.id, c]))

  const nombresSede = new Map(ctx.sedesTodas.map((x) => [x.id, x.nombre]))
  const verSedes = ctx.sedesTodas.length > 0 && !sede
  const vacio = m.total === 0 && m.canceladas === 0
  // demanda esperada de los próximos días (no depende del período elegido); quien marca eventos/cierres: encargado o más
  const pr = await cargarPrediccion(ctx)
  // «De dónde vienen las reservas» solo aparece si el negocio guardó algún enlace por origen
  const { data: fuentes } = await supabase.from('reserva_fuentes').select('nombre, codigo').eq('negocio_id', negocio.id).order('creado_en')
  const etiquetasTipo = Object.fromEntries((await cargarTiposReserva(ctx, sede?.id)).map((t) => [t.clave, t.etiqueta]))
  const puedeMarcar = ['superadmin', 'owner', 'admin', 'encargado'].includes(ctx.rol)

  return (
    <>
      <PrediccionDemanda pred={pr.pred} hoy={pr.hoy} puedeMarcar={puedeMarcar} marcasDisponibles={pr.marcasDisponibles} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        <Tile i={0} valor={m.total} etiqueta={`Reservas (${dias} días)`} color="text-rs-lav" sub={m.canceladas ? `${m.canceladas} cancelada${m.canceladas > 1 ? 's' : ''} aparte` : 'Sin cancelaciones'} />
        <Tile i={1} valor={m.personas.total} etiqueta={`Personas (${dias} días)`} color="text-rs-lav" sub={m.personas.sinDato ? `${m.personas.sinDato} reserva${m.personas.sinDato > 1 ? 's' : ''} sin cantidad cargada` : 'Sin contar canceladas'} />
        <div className="reveal card card-hover p-4 sm:p-5" style={{ ['--i' as string]: 2 }}>
          <div className="text-2xl font-bold tabular-nums text-rs-ok sm:text-3xl">{m.promPersonas.toLocaleString('es-AR')}</div>
          <div className="card-title mt-3">Prom. personas</div><div className="mt-1 text-xs text-rs-muted/80">por reserva</div>
        </div>
        <div className="reveal card card-hover p-4 sm:p-5" style={{ ['--i' as string]: 3 }}>
          <div className="text-2xl font-bold tabular-nums text-rs-ok sm:text-3xl">{m.horarioTop ?? '—'}</div>
          <div className="card-title mt-3">{m.porTurno ? 'Turno top' : 'Horario top'}</div><div className="mt-1 text-xs text-rs-muted/80">el más reservado</div>
        </div>
      </div>

      <MonitorTipos tipos={m.porTipo} etiquetas={etiquetasTipo} rotulo={rotulo} claveGuardado={`rs:metricas-tipos:${negocio.id}`} />

      {!!fuentes?.length && <CuadroOrigen datos={m.porFuente} fuentes={fuentes as { nombre: string; codigo: string }[]} rotulo={rotulo} />}

      <div className="grid gap-4 lg:grid-cols-2">
        {ambas ? (
          <TarjetaGrafico i={3} titulo={`Evolución ${nombreModo}: reservas y personas — ${rotulo}`} vacio={vacio} columnas={[colSerie, 'Reservas', 'Personas']} filas={serie.map((d, k) => [d.titulo, d.valor, serieP[k]?.valor ?? 0])} ancho>
            <GraficoLineaDoble reservas={serie} personas={serieP} />
          </TarjetaGrafico>
        ) : (
          <TarjetaGrafico i={3} titulo={`Evolución ${nombreModo} — ${rotulo}`} vacio={vacio} columnas={[colSerie, Unidad]} filas={serie.map((d) => [d.titulo, d.valor])} ancho>
            <GraficoLinea puntos={serie} unidad={unidad} tendencia />
          </TarjetaGrafico>
        )}
        {ambas ? (
          <TarjetaGrafico i={4} titulo={`Días más fuertes: reservas y personas — ${rotulo}`} vacio={vacio} columnas={['Día', 'Reservas', 'Personas']} filas={m.porDiaSemana.map((d, k) => [d.etiqueta, d.valor, m.personas.porDiaSemana[k].valor])}>
            <GraficoColumnasDobles datos={m.porDiaSemana.map((d, k) => ({ etiqueta: d.etiqueta, reservas: d.valor, personas: m.personas.porDiaSemana[k].valor }))} />
          </TarjetaGrafico>
        ) : (
          <TarjetaGrafico i={4} titulo={`Días más fuertes (${unidad}) — ${rotulo}`} vacio={vacio} columnas={['Día', Unidad]} filas={g.porDiaSemana.map((d) => [d.etiqueta, d.valor])}>
            <GraficoColumnas datos={g.porDiaSemana} unidad={unidad} titulo={`${Unidad} por día de la semana`} />
          </TarjetaGrafico>
        )}
        <TarjetaGrafico i={5} titulo={`${m.porTurno ? 'Turnos' : 'Horarios'} más reservados — ${rotulo}`} vacio={m.porHorario.length === 0} columnas={[m.porTurno ? 'Turno' : 'Horario', 'Reservas']} filas={m.porHorario.map((d) => [d.etiqueta, d.valor])}>
          <BarrasHorizontales datos={m.porHorario} />
        </TarjetaGrafico>
        <TarjetaGrafico i={6} titulo={`${Unidad} por estado — ${rotulo}`} vacio={g.porEstado.length === 0} columnas={['Estado', Unidad]} filas={g.porEstado.map((d) => [labelEstado(d.estado), d.valor])}>
          <BarraApilada datos={g.porEstado.map((d) => ({ etiqueta: labelEstado(d.estado), valor: d.valor, color: COLOR_ESTADO[d.estado] ?? '#7a9050' }))} />
        </TarjetaGrafico>
        {verSedes && (
          <TarjetaGrafico i={7} titulo={`${Unidad} por sede — ${rotulo}`} vacio={g.porSede.length === 0} columnas={['Sede', Unidad]} filas={g.porSede.map((d) => [d.sucursal_id ? nombresSede.get(d.sucursal_id) ?? '—' : 'Sin sede', d.valor])}>
            <BarrasHorizontales datos={g.porSede.map((d) => ({ etiqueta: d.sucursal_id ? nombresSede.get(d.sucursal_id) ?? '—' : 'Sin sede', valor: d.valor }))} unidad={unidad} />
          </TarjetaGrafico>
        )}
      </div>

      <section className="reveal card p-5" style={{ ['--i' as string]: 8 }}>
        <h2 className="card-title">Clientes recurrentes — {rotulo}</h2>
        <div className="mt-4 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div>
            <div className="text-4xl font-bold tabular-nums text-rs-lime">{m.pctRecurrentes.toLocaleString('es-AR', { minimumFractionDigits: 1 })}%</div>
            <p className="mt-1 text-sm text-rs-muted">de clientes son recurrentes</p>
            <div className="mt-5 grid grid-cols-2 gap-4 border-t border-rs-border pt-4">
              <div><div className="text-2xl font-bold tabular-nums text-rs-ok">{m.recurrentes}</div><div className="text-xs text-rs-muted">recurrentes</div></div>
              <div><div className="text-2xl font-bold tabular-nums">{m.nuevos}</div><div className="text-xs text-rs-muted">nuevos</div></div>
            </div>
            <p className="mt-4 text-xs text-rs-muted">Recurrente: reservó 2 o más veces en el período, o ya había reservado antes. Solo cuentan clientes con teléfono.</p>
          </div>
          <div>
            <h3 className="card-title mb-2">Los que más vuelven</h3>
            {m.topRecurrentes.length === 0 ? <p className="py-6 text-sm text-rs-muted">No hay clientes recurrentes en este período.</p> : (
              <ul className="divide-y divide-rs-border/60">
                {m.topRecurrentes.map((t) => {
                  const c = cliente.get(t.cliente_id)
                  return (
                    <li key={t.cliente_id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <Link href={`/clientes/${t.cliente_id}`} className="min-w-0 truncate font-medium transition-colors hover:text-rs-lime">{c?.nombre ?? 'Cliente'}<span className="ml-2 text-xs font-normal text-rs-muted">{c?.telefono}</span></Link>
                      <span className="shrink-0 tabular-nums"><span className="font-semibold">{t.reservas}</span> <span className="text-xs text-rs-muted">reservas · última {fechaCorta(t.ultima)}</span></span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      </section>
    </>
  )
}

const COLOR_ESTADO_PEDIDO: Record<string, string> = { nuevo: '#a5b4fc', aceptado: '#c8e62b', preparando: '#f5b942', listo: '#5ecc6e', en_camino: '#5ecc6e', entregado: '#7a9050', cancelado: '#f0706b' }
const COLOR_TIPO: Record<string, string> = { retiro: '#a5b4fc', delivery: '#f5b942', mesa: '#5ecc6e' }
const COLOR_PAGO: Record<string, string> = { efectivo: '#5ecc6e', transferencia: '#a5b4fc', tarjeta: '#f5b942' }

async function MetricasDePedidos({ p }: { p: Periodo }) {
  const { ctx, dias, hoy, desde, modo, nombreModo, rotulo } = p
  const { supabase, negocio, sede } = ctx
  const [{ m, productos }, { data: mediosCat }] = await Promise.all([cargarPedidos(ctx, desde, hoy), supabase.from('pedido_medios').select('clave, etiqueta').eq('negocio_id', negocio.id)])
  const nombresMedios = Object.fromEntries((mediosCat ?? []).map((x) => [x.clave as string, x.etiqueta as string]))
  const serie = serieEvolucion(m.porDia, modo)
  const serieVentas = serieEvolucion(m.ventasPorDia, modo)

  const vacio = m.total === 0 && m.cancelados === 0
  const etapa = modo === 'dia' ? 'Día' : modo === 'semana' ? 'Semana' : 'Mes'

  return (
    <>
      {sede && <p className="rounded-md bg-rs-raised/50 px-3 py-2 text-xs text-rs-muted">Los pedidos no se registran por sede: acá ves los de todo el negocio.</p>}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Tile i={0} valor={m.total} etiqueta={`Pedidos (${dias} días)`} color="text-rs-lav" sub={m.cancelados ? `${m.cancelados} cancelado${m.cancelados > 1 ? 's' : ''} aparte` : 'Sin cancelaciones'} />
        <div className="reveal card card-hover p-4 sm:p-5" style={{ ['--i' as string]: 1 }}>
          <div className="text-2xl font-bold tabular-nums text-rs-ok sm:text-3xl">{dinero(m.ventas)}</div>
          <div className="card-title mt-3">Ventas</div><div className="mt-1 text-xs text-rs-muted/80">sin contar cancelados</div>
        </div>
        <div className="reveal card card-hover p-4 sm:p-5" style={{ ['--i' as string]: 2 }}>
          <div className="text-2xl font-bold tabular-nums text-rs-ok sm:text-3xl">{m.total ? dinero(m.ticket) : '—'}</div>
          <div className="card-title mt-3">Ticket promedio</div><div className="mt-1 text-xs text-rs-muted/80">por pedido</div>
        </div>
        <div className="reveal card card-hover p-4 sm:p-5" style={{ ['--i' as string]: 3 }}>
          <div className="text-2xl font-bold tabular-nums text-rs-ok sm:text-3xl">{m.horaTop ?? '—'}</div>
          <div className="card-title mt-3">Hora pico</div><div className="mt-1 text-xs text-rs-muted/80">la que más pedidos recibe</div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <TarjetaGrafico i={4} titulo={`Pedidos ${nombreModo} — ${rotulo}`} vacio={vacio} columnas={[etapa, 'Pedidos']} filas={serie.map((d) => [d.titulo, d.valor])}>
          <GraficoLinea puntos={serie} unidad="pedidos" tendencia />
        </TarjetaGrafico>
        <TarjetaGrafico i={5} titulo={`Ventas ${nombreModo} — ${rotulo}`} vacio={vacio} columnas={[etapa, 'Ventas']} filas={serieVentas.map((d) => [d.titulo, dinero(d.valor)])}>
          <GraficoLinea puntos={serieVentas} unidad="en ventas" tendencia formato="dinero" />
        </TarjetaGrafico>
        <TarjetaGrafico i={6} titulo={`Días más fuertes — ${rotulo}`} vacio={vacio} columnas={['Día', 'Pedidos']} filas={m.porDiaSemana.map((d) => [d.etiqueta, d.valor])}>
          <GraficoColumnas datos={m.porDiaSemana} unidad="pedidos" titulo="Pedidos por día de la semana" />
        </TarjetaGrafico>
        <TarjetaGrafico i={7} titulo={`Horas con más pedidos — ${rotulo}`} vacio={m.porHora.length === 0} columnas={['Hora', 'Pedidos']} filas={m.porHora.map((d) => [d.etiqueta, d.valor])}>
          <BarrasHorizontales datos={m.porHora} unidad="pedidos" />
        </TarjetaGrafico>
        <TarjetaGrafico i={8} titulo={`Productos más pedidos — ${rotulo}`} vacio={productos.length === 0} columnas={['Producto', 'Unidades', 'Ventas']} filas={productos.map((d) => [d.etiqueta, d.valor, dinero(d.ventas)])}>
          <BarrasHorizontales datos={productos} unidad="unidades" anchoEtiqueta="9rem" />
        </TarjetaGrafico>
        <TarjetaGrafico i={9} titulo={`Pedidos por tipo — ${rotulo}`} vacio={m.porTipo.length === 0} columnas={['Tipo', 'Pedidos']} filas={m.porTipo.map((d) => [labelTipo(d.tipo), d.valor])}>
          <BarraApilada datos={m.porTipo.map((d) => ({ etiqueta: labelTipo(d.tipo), valor: d.valor, color: COLOR_TIPO[d.tipo] ?? '#7a9050' }))} />
        </TarjetaGrafico>
        <TarjetaGrafico i={10} titulo={`Medios de pago — ${rotulo}`} vacio={m.porPago.length === 0} columnas={['Medio', 'Pedidos']} filas={m.porPago.map((d) => [labelPago(d.medio, null, nombresMedios), d.valor])}>
          <BarraApilada datos={m.porPago.map((d) => ({ etiqueta: labelPago(d.medio, null, nombresMedios), valor: d.valor, color: COLOR_PAGO[d.medio] ?? '#7a9050' }))} />
        </TarjetaGrafico>
        <TarjetaGrafico i={11} titulo={`Pedidos por estado — ${rotulo}`} vacio={m.porEstado.length === 0} columnas={['Estado', 'Pedidos']} filas={m.porEstado.map((d) => [labelEstadoPedido(d.estado), d.valor])}>
          <BarraApilada datos={m.porEstado.map((d) => ({ etiqueta: labelEstadoPedido(d.estado), valor: d.valor, color: COLOR_ESTADO_PEDIDO[d.estado] ?? '#7a9050' }))} />
        </TarjetaGrafico>
      </div>

      <section className="reveal card p-5" style={{ ['--i' as string]: 12 }}>
        <h2 className="card-title">Clientes que piden — {rotulo}</h2>
        <div className="mt-4 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div>
            <div className="text-4xl font-bold tabular-nums text-rs-lime">{m.pctRecurrentes.toLocaleString('es-AR', { minimumFractionDigits: 1 })}%</div>
            <p className="mt-1 text-sm text-rs-muted">de clientes son recurrentes</p>
            <div className="mt-5 grid grid-cols-2 gap-4 border-t border-rs-border pt-4">
              <div><div className="text-2xl font-bold tabular-nums text-rs-ok">{m.recurrentes}</div><div className="text-xs text-rs-muted">recurrentes</div></div>
              <div><div className="text-2xl font-bold tabular-nums">{m.nuevos}</div><div className="text-xs text-rs-muted">nuevos</div></div>
            </div>
            <p className="mt-4 text-xs text-rs-muted">Recurrente: pidió 2 o más veces en el período, o ya había pedido antes. Solo cuentan pedidos con cliente o teléfono.</p>
          </div>
          <div>
            <h3 className="card-title mb-2">Los que más piden</h3>
            {m.topClientes.length === 0 ? <p className="py-6 text-sm text-rs-muted">No hay pedidos de clientes identificados en este período.</p> : (
              <ul className="divide-y divide-rs-border/60">
                {m.topClientes.map((c) => (
                  <li key={c.clave} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    {c.cliente_id
                      ? <span className="min-w-0 truncate"><Link href={`/clientes/${c.cliente_id}`} className="font-medium transition-colors hover:text-rs-lime">{c.nombre || 'Cliente'}</Link><span className="ml-2 text-xs font-normal text-rs-muted"><TelefonoWA tel={c.telefono} vacio={null} /></span></span>
                      : <span className="min-w-0 truncate font-medium">{c.nombre || 'Cliente'}<span className="ml-2 text-xs font-normal text-rs-muted"><TelefonoWA tel={c.telefono} vacio={null} /></span></span>}
                    <span className="shrink-0 tabular-nums"><span className="font-semibold">{c.pedidos}</span> <span className="text-xs text-rs-muted">pedidos · {dinero(c.gastado)} · último {fechaCorta(c.ultima)}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </>
  )
}
