import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowDown, ArrowUp, Scale } from 'lucide-react'
import { BarrasHorizontales, GraficoLinea } from '@/components/charts'
import SelectorPeriodo from '@/components/selector-periodo'
import { calcular, cargarEntidades, cargarFilas, MEDIDAS, sumar, type Fila, type Formato, type Medida, type Seccion, type Vista } from '@/lib/comparar-datos'
import { getContexto } from '@/lib/context'
import { fechaCorta, hoyEn, sumarDias } from '@/lib/fechas'
import { agrupacionAuto, serieEvolucion, type Agrupacion } from '@/lib/metricas'
import { diasEnRango, leerRango } from '@/lib/periodo'
import { dinero } from '@/lib/pedidos'

const DIAS_VALIDOS = [7, 14, 30, 90, 180]

const mostrar = (x: number | null, f: Formato) => (x === null ? '—' : f === 'dinero' ? dinero(x) : f === 'porcentaje' ? `${x.toLocaleString('es-AR')}%` : x.toLocaleString('es-AR'))

/** Cuánto cambió contra los días inmediatamente anteriores. Sin datos antes no hay con qué comparar. */
function Variacion({ actual, antes }: { actual: number; antes: number }) {
  if (!antes) return <span className="block text-xs text-rs-muted/70">sin datos antes</span>
  const p = Math.round(((actual - antes) / antes) * 100)
  if (p === 0) return <span className="block text-xs text-rs-muted">igual</span>
  const Icono = p > 0 ? ArrowUp : ArrowDown
  return <span className={'flex items-center justify-end gap-0.5 text-xs ' + (p > 0 ? 'text-rs-ok' : 'text-rs-danger')}><Icono size={11} aria-hidden />{p > 0 ? '+' : ''}{p}%</span>
}

// Solo el superadmin: compara negocios o sedes entre sí. No depende del negocio ni de la sede elegidos en la barra de arriba.
export default async function CompararPage({ searchParams }: { searchParams: Promise<{ ver?: string; seccion?: string; por?: string; ids?: string; dias?: string; agrupar?: string; desde?: string; hasta?: string }> }) {
  const ctx = await getContexto()
  if (!ctx.esSuperadmin) redirect('/')
  const sp = await searchParams

  const hoyReal = hoyEn(ctx.negocio.zona_horaria)
  const rango = leerRango(sp, hoyReal)
  const diasPedidos = DIAS_VALIDOS.includes(Number(sp.dias)) ? Number(sp.dias) : 30
  const hasta = rango?.hasta ?? hoyReal
  const desde = rango?.desde ?? sumarDias(hoyReal, -(diasPedidos - 1))
  const dias = rango ? diasEnRango(rango) : diasPedidos
  const agrupar = ['dia', 'semana', 'mes'].includes(sp.agrupar ?? '') ? sp.agrupar! : 'auto'
  const modo: Agrupacion = agrupar === 'auto' ? agrupacionAuto(dias) : (agrupar as Agrupacion)

  const vista: Vista = sp.ver === 'sedes' ? 'sedes' : 'negocios'
  const seccion: Seccion = vista === 'negocios' && sp.seccion === 'pedidos' ? 'pedidos' : 'reservas'   // los pedidos no se registran por sede
  const medidas = MEDIDAS[seccion]
  const medida: Medida = medidas.find((m) => m.clave === sp.por) ?? medidas[0]

  const entidades = await cargarEntidades(ctx, vista, seccion)
  const pedidas = new Set((sp.ids ?? '').split(',').filter(Boolean))
  const elegidas = entidades.filter((e) => pedidas.has(e.id))
  const comparadas = elegidas.length ? elegidas : entidades
  const filas = await cargarFilas(ctx, comparadas, seccion, desde, hasta)

  const valor = (f: Fila, m: Medida) => calcular(f.valores[m.clave], m.formato)
  const ordenadas = [...filas].sort((a, b) => (valor(b, medida) ?? -1) - (valor(a, medida) ?? -1) || a.entidad.nombre.localeCompare(b.entidad.nombre))

  // Dirección de la pantalla con un cambio (lo que no se toca se conserva)
  const base: Record<string, string> = {
    ...(vista === 'sedes' ? { ver: 'sedes' } : {}),
    ...(seccion === 'pedidos' ? { seccion: 'pedidos' } : {}),
    ...(medida !== medidas[0] ? { por: medida.clave } : {}),
    ...(elegidas.length ? { ids: elegidas.map((e) => e.id).join(',') } : {}),
  }
  const periodoUrl: Record<string, string> = rango ? { desde, hasta } : { dias: String(dias) }
  const href = (cambio: Record<string, string>) => {
    const p = new URLSearchParams({ ...base, ...periodoUrl, ...(agrupar !== 'auto' ? { agrupar } : {}), ...cambio })
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k)
    return `/comparar?${p.toString()}`
  }
  // Tocar un nombre: si estaban todos, queda solo ese; después cada toque suma o saca.
  const alternar = (id: string) => {
    const ids = new Set(elegidas.map((e) => e.id))
    if (ids.has(id)) ids.delete(id); else ids.add(id)
    return href({ ids: [...ids].join(',') })
  }
  const chip = (on: boolean) => 'inline-flex min-h-8 items-center rounded-full border px-3 py-1 text-sm font-medium transition ' + (on ? 'border-rs-lime/70 bg-rs-lime/15 text-rs-lime' : 'border-rs-control text-rs-muted hover:border-rs-lime/40 hover:text-rs-text')

  const unidadSerie = medida.serie ? medida : medidas[0]   // la evolución solo existe para cantidades e importes
  const series = ordenadas.map((f) => ({ f, puntos: serieEvolucion(f.series[unidadSerie.clave] ?? [], modo) }))
  const topeSeries = Math.max(0, ...series.flatMap((s) => s.puntos.map((p) => p.valor)))   // misma escala en todos, para que se puedan comparar
  const nombreModo = modo === 'dia' ? 'por día' : modo === 'semana' ? 'por semana' : 'por mes'

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="animate-fade-up">
          <h1 className="flex items-center gap-2 text-xl font-bold sm:text-2xl"><Scale className="text-rs-lime" size={22} />Comparar</h1>
          <p className="text-sm text-rs-muted">Todos tus {vista === 'sedes' ? 'locales con sedes' : 'negocios'} · {fechaCorta(desde)} al {fechaCorta(hasta)} · solo superadmin</p>
        </div>
        <SelectorPeriodo key={`${desde}|${hasta}`} ruta="/comparar" extra={base} dias={dias} agrupar={agrupar} desde={rango ? desde : undefined} hasta={rango ? hasta : undefined} hoy={hoyReal} />
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <nav aria-label="Comparar entre" className="flex gap-2">
          <Link href={href({ ver: '', ids: '' })} aria-current={vista === 'negocios' ? 'page' : undefined} className={chip(vista === 'negocios')}>Por negocios</Link>
          <Link href={href({ ver: 'sedes', ids: '', seccion: '', por: seccion === 'pedidos' ? '' : base.por ?? '' })} aria-current={vista === 'sedes' ? 'page' : undefined} className={chip(vista === 'sedes')}>Por sedes</Link>
        </nav>
        {vista === 'negocios' ? (
          <nav aria-label="Qué comparar" className="flex gap-2">
            <Link href={href({ seccion: '', por: '', ids: '' })} aria-current={seccion === 'reservas' ? 'page' : undefined} className={chip(seccion === 'reservas')}>Reservas</Link>
            <Link href={href({ seccion: 'pedidos', por: '', ids: '' })} aria-current={seccion === 'pedidos' ? 'page' : undefined} className={chip(seccion === 'pedidos')}>Pedidos</Link>
          </nav>
        ) : <p className="text-xs text-rs-muted">Por sede se comparan reservas: los pedidos no se registran por sede.</p>}
      </div>

      {entidades.length === 0 ? (
        <p className="card p-6 text-sm text-rs-muted">{vista === 'sedes' ? 'Ningún negocio con reservas tiene sedes cargadas.' : 'Ningún negocio tiene este módulo encendido.'}</p>
      ) : (
        <>
          <nav aria-label="Cuáles comparar" className="flex flex-wrap gap-2">
            <Link href={href({ ids: '' })} aria-current={!elegidas.length ? 'true' : undefined} className={chip(!elegidas.length)}>Todos</Link>
            {entidades.map((e) => {
              const on = elegidas.some((x) => x.id === e.id)
              return <Link key={e.id} href={alternar(e.id)} scroll={false} aria-current={on ? 'true' : undefined} className={chip(on)}>{e.nombre}</Link>
            })}
          </nav>

          <section className="reveal card min-w-0 p-5">
            <h2 className="card-title">{medida.titulo}</h2>
            <nav aria-label="Ordenar y graficar por" className="mb-4 mt-3 flex flex-wrap gap-1.5">
              {medidas.map((m) => (
                <Link key={m.clave} href={href({ por: m === medidas[0] ? '' : m.clave })} scroll={false} aria-current={m === medida ? 'true' : undefined}
                  className={'rounded-lg border px-2.5 py-1 text-[13px] font-medium transition ' + (m === medida ? 'border-rs-lime/40 bg-rs-lime/10 text-rs-text' : 'border-transparent text-rs-muted hover:bg-rs-raised hover:text-rs-text')}>{m.corto}</Link>
              ))}
            </nav>
            <BarrasHorizontales datos={ordenadas.map((f) => ({ etiqueta: f.entidad.nombre, valor: valor(f, medida) ?? 0 }))} formato={medida.formato} unidad={medida.formato === 'porcentaje' || medida.formato === 'dinero' ? '' : medida.corto.toLowerCase()} anchoEtiqueta="min(13rem, 38%)" />
          </section>

          <section className="reveal card min-w-0 p-5">
            <h2 className="card-title">Todas las medidas</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <caption className="sr-only">Comparación de {seccion} entre {vista}</caption>
                <thead>
                  <tr>
                    <th scope="col" className="th">{vista === 'sedes' ? 'Sede' : 'Negocio'}</th>
                    {medidas.map((m) => (
                      <th key={m.clave} scope="col" className="th text-right" aria-sort={m === medida ? 'descending' : undefined}>
                        <Link href={href({ por: m === medidas[0] ? '' : m.clave })} scroll={false} className={'hover:text-rs-lime ' + (m === medida ? 'text-rs-lime' : '')}>{m.corto}{m === medida ? ' ↓' : ''}</Link>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ordenadas.map((f) => (
                    <tr key={f.entidad.id} className="border-t border-rs-border/60 align-top">
                      <th scope="row" className="td text-left font-medium">{f.entidad.nombre}</th>
                      {medidas.map((m) => (
                        <td key={m.clave} className="td text-right tabular-nums">
                          {mostrar(valor(f, m), m.formato)}
                          {m.variacion && <Variacion actual={f.valores[m.clave].n} antes={f.anterior[m.clave]} />}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                {ordenadas.length > 1 && (
                  <tfoot>
                    <tr className="border-t-2 border-rs-control align-top font-semibold">
                      <th scope="row" className="td text-left">Total</th>
                      {medidas.map((m) => {
                        const total = sumar(ordenadas.map((f) => f.valores[m.clave]))
                        const conAntes = ordenadas.filter((f) => f.anterior[m.clave])   // la variación del total compara solo a los que ya tenían datos: uno nuevo no es crecimiento
                        return (
                          <td key={m.clave} className="td text-right tabular-nums">
                            {mostrar(calcular(total, m.formato), m.formato)}
                            {m.variacion && <Variacion actual={conAntes.reduce((s, f) => s + f.valores[m.clave].n, 0)} antes={conAntes.reduce((s, f) => s + f.anterior[m.clave], 0)} />}
                          </td>
                        )
                      })}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            <p className="mt-3 text-xs text-rs-muted">La flecha compara con los {dias} días anteriores; la del total, solo entre los que ya tenían datos en esos días. Los promedios y porcentajes del total se calculan sobre todo junto, no como promedio de las filas.{vista === 'sedes' ? ' Las reservas sin sede asignada no entran.' : ''}</p>
          </section>

          <section>
            <h2 className="card-title mb-3">Evolución de {unidadSerie.corto.toLowerCase()} {nombreModo} — misma escala en todos</h2>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {series.map(({ f, puntos }) => (
                <div key={f.entidad.id} className="card min-w-0 p-4">
                  <h3 className="mb-2 truncate text-sm font-semibold" title={f.entidad.nombre}>{f.entidad.nombre}</h3>
                  {f.valores[unidadSerie.clave].n === 0
                    ? <p className="py-12 text-center text-sm text-rs-muted">No hay datos en este período.</p>
                    : <GraficoLinea puntos={puntos} unidad={unidadSerie.corto.toLowerCase()} formato={unidadSerie.formato === 'dinero' ? 'dinero' : 'numero'} maximo={topeSeries} alto={170} />}
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  )
}
