'use client'

import { unirNombre } from '@/lib/nombres'
import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { ArrowUp, Check, MessageCircle, Minus, PackageCheck, Plus, Search, ShoppingBag, X } from 'lucide-react'
import type { Marca } from '@/lib/marca'
import { crearPedidoPublico, crearSolicitudPedidoPublico, simularPedidoPublico, type ResultadoPedidoPublico, type ResultadoSolicitudPedido, type VistaPreviaPedido } from '@/app/carta/[slug]/actions'
import { limpiarCampana } from '@/lib/promos'
import { SLUG_DEMO } from '@/lib/demo'
import EtiquetaCarta from '@/components/etiqueta-carta'
import FotoProducto from '@/components/foto-producto'
import { formatearPrecio, textoPrecio, type ConfigCarta, type ProductoCarta } from '@/lib/carta'
import { CONFIG_PEDIDOS_POR_DEFECTO, dinero, labelPago, labelTipo, mensajeCupon, type ConfigPedidos, type EntregaPedido, type MedioPedido } from '@/lib/pedidos'
import { costoEnvioFinal, estadoPedidos, mediosDisponibles } from '@/lib/pedidos-horarios'

export interface CategoriaPublica { id: string; nombre: string; descripcion: string | null; productos: (ProductoCarta & { img: string | null })[] }
/** Lo que la carta pública sabe de los pedidos del negocio (no incluye los datos para transferir: se muestran recién al hacer el pedido). */
export interface PedidosPublicos extends Omit<ConfigPedidos, 'aceptar_auto' | 'medios'> {
  medios: (Omit<MedioPedido, 'datos'> & { tieneDatos: boolean })[]; ahora: string
  /** Si el negocio tiene descuentos automáticos y/o cupones (los detalles y los códigos no se publican: los calcula el servidor). */
  descuentos: { auto: boolean; cupones: boolean }
}
const configDe = (p: PedidosPublicos): ConfigPedidos => ({ ...CONFIG_PEDIDOS_POR_DEFECTO, ...p, aceptar_auto: false, medios: p.medios.map((m) => ({ ...m, datos: null })) })
interface Linea { producto_id: string; nombre: string; variante: string | null; precio: number; cantidad: number }
const clave = (producto: string, variante: string | null) => `${producto}|${variante ?? ''}`

/** Carta pública. Si el negocio tiene Pedidos encendido, cada producto se puede agregar a un pedido y confirmarlo sin salir de la página. */
export default function CartaPublica({ slug, nombre, config, categorias, pedidos, marca, logoRisto }: { slug: string; nombre: string; config: ConfigCarta; categorias: CategoriaPublica[]; pedidos: PedidosPublicos | null; marca?: Marca; logoRisto?: string }) {
  // Los horarios se evalúan con la hora de este momento (la página puede estar guardada desde hace un rato): se vuelve a mirar cada 30 segundos
  const [ahora, setAhora] = useState(() => (pedidos ? new Date(pedidos.ahora) : new Date()))
  useEffect(() => { setAhora(new Date()); const t = setInterval(() => setAhora(new Date()), 30_000); return () => clearInterval(t) }, [])
  const cfgPed = pedidos ? configDe(pedidos) : null
  const estados = cfgPed ? cfgPed.entregas.filter((e) => e.activo).map((e) => ({ e, ...estadoPedidos(cfgPed, e, ahora) })) : []
  const abiertas: EntregaPedido[] = estados.filter((x) => x.abierto).map((x) => x.e)
  const fuera = estados.filter((x) => !x.abierto && (x.motivo === 'horario' || x.motivo === 'fecha'))
  const puedePedir = !!pedidos?.recibe && abiertas.length > 0
  // Los productos "solo en el local" se ven siempre, pero únicamente se piden desde la mesa (enlace con ?mesa=…, como el QR de la mesa) y con la entrega "mesa" abierta
  const [enMesa, setEnMesa] = useState(false)
  useEffect(() => { setEnMesa(!!new URLSearchParams(window.location.search).get('mesa')) }, [])
  const mesaPedible = enMesa && abiertas.some((e) => e.base === 'mesa')
  const soloLocalIds = useMemo(() => new Set(categorias.flatMap((c) => c.productos.filter((p) => p.solo_local).map((p) => p.id))), [categorias])
  const [carrito, setCarrito] = useState<Record<string, Linea>>({})
  const [abierto, setAbierto] = useState(false)
  const [listo, setListo] = useState(false)
  const [exito, setExito] = useState<Extract<ResultadoPedidoPublico, { ok: true }> | null>(null)
  const [seguirHref, setSeguirHref] = useState('')   // página de seguimiento del pedido: <esta carta>/pedido (la carta vive en distintos dominios, por eso se arma en el navegador)
  useEffect(() => { setSeguirHref(`${window.location.pathname.replace(/\/$/, '')}/pedido`) }, [])

  // el carrito se recuerda en este navegador (por si se recarga o se vuelve más tarde)
  useEffect(() => { try { const g = localStorage.getItem('carrito:' + slug); if (g) setCarrito(JSON.parse(g)) } catch { /* sin almacenamiento */ } setListo(true) }, [slug])
  useEffect(() => { if (!listo) return; try { localStorage.setItem('carrito:' + slug, JSON.stringify(carrito)) } catch { /* sin almacenamiento */ } }, [carrito, listo, slug])

  // celular: buscador (carta larga), categoría activa según el scroll y botón de volver arriba
  const [busqueda, setBusqueda] = useState('')
  const [activa, setActiva] = useState<string | null>(null)
  const [verArriba, setVerArriba] = useState(false)
  const sinTilde = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const q = sinTilde(busqueda.trim())
  const totalProductos = categorias.reduce((n, c) => n + c.productos.length, 0)
  const visibles = useMemo(() => (!q ? categorias : categorias.map((c) => ({ ...c, productos: c.productos.filter((p) => sinTilde(`${p.nombre} ${p.descripcion ?? ''}`).includes(q)) })).filter((c) => c.productos.length > 0)), [categorias, q]) // eslint-disable-line react-hooks/exhaustive-deps
  const navRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (visibles.length < 2) return
    const obs = new IntersectionObserver((es) => { const v = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) setActiva(v.target.id.slice(2)) }, { rootMargin: '-100px 0px -65% 0px' })
    visibles.forEach((c) => { const el = document.getElementById('c-' + c.id); if (el) obs.observe(el) })
    return () => obs.disconnect()
  }, [visibles])
  useEffect(() => { const ul = navRef.current, chip = activa ? document.getElementById('chip-' + activa) : null; if (ul && chip) ul.scrollTo({ left: chip.offsetLeft - ul.clientWidth / 2 + chip.clientWidth / 2, behavior: 'smooth' }) }, [activa])
  useEffect(() => { const f = () => setVerArriba(window.scrollY > 700); f(); window.addEventListener('scroll', f, { passive: true }); return () => window.removeEventListener('scroll', f) }, [])

  useEffect(() => {
    if (!listo || mesaPedible) return
    setCarrito((c) => (Object.values(c).some((l) => soloLocalIds.has(l.producto_id)) ? Object.fromEntries(Object.entries(c).filter(([, l]) => !soloLocalIds.has(l.producto_id))) : c))
  }, [listo, mesaPedible, soloLocalIds])
  const lineas = Object.values(carrito)
  const unidades = lineas.reduce((s, l) => s + l.cantidad, 0)
  const subtotal = lineas.reduce((s, l) => s + l.precio * l.cantidad, 0)
  const cambiar = (p: ProductoCarta, variante: string | null, precio: number, delta: number) => setCarrito((c) => {
    const k = clave(p.id, variante), actual = c[k]?.cantidad ?? 0, n = Math.max(0, Math.min(99, actual + delta))
    const { [k]: _quitado, ...resto } = c; void _quitado
    return n === 0 ? resto : { ...resto, [k]: { producto_id: p.id, nombre: p.nombre, variante, precio, cantidad: n } }
  })
  const cant = (id: string, variante: string | null) => carrito[clave(id, variante)]?.cantidad ?? 0
  const stepper = (p: ProductoCarta, variante: string | null, precio: number) => {
    const n = cant(p.id, variante)
    return n === 0
      ? <button type="button" onClick={() => cambiar(p, variante, precio, 1)} aria-label={`Agregar ${p.nombre}${variante ? ' ' + variante : ''}`} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-rs-lime px-4 text-sm font-semibold text-rs-on-lime transition hover:brightness-95 active:scale-[.97]"><Plus size={15} />Agregar</button>
      : <span className="inline-flex h-10 items-center rounded-full border border-rs-lime/50 bg-rs-lime/10">
          <button type="button" onClick={() => cambiar(p, variante, precio, -1)} aria-label="Quitar uno" className="grid h-10 w-10 place-items-center text-rs-lime"><Minus size={15} /></button>
          <span className="min-w-6 text-center text-sm font-bold tabular-nums" aria-live="polite">{n}</span>
          <button type="button" onClick={() => cambiar(p, variante, precio, 1)} aria-label="Agregar uno más" className="grid h-10 w-10 place-items-center text-rs-lime"><Plus size={15} /></button>
        </span>
  }

  return (
    <div className="min-h-screen">
      {/* Mismo encabezado que el sitio de reservas del local: logo, adorno, frase y colores propios */}
      {marca?.ornamento_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={marca.ornamento_url} alt="" aria-hidden className="pointer-events-none fixed -bottom-16 -left-20 -z-10 w-64 rotate-180 select-none opacity-[.12] sm:w-80" />
      )}
      <header className={'relative isolate overflow-hidden border-b border-rs-raised bg-rs-header px-4 text-center ' + (marca?.logo_url ? 'pb-5 pt-8' : 'pb-4 pt-8')}>
        {marca?.ornamento_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={marca.ornamento_url} alt="" aria-hidden className="pointer-events-none absolute -right-8 -top-4 -z-10 w-48 select-none opacity-25 sm:-right-4 sm:w-64" />
        )}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {marca?.logo_url && (marca.logo_forma === 'libre'
          ? <img src={marca.logo_url} alt="" className="mx-auto mb-3 h-auto max-h-32 w-auto max-w-[85%] object-contain" />
          : <img src={marca.logo_url} alt="" width={96} height={96} className="mx-auto mb-3 h-24 w-24 rounded-full object-cover shadow-[0_10px_30px_-8px_rgba(0,0,0,.6)] ring-1 ring-rs-lime/30" />)}
        <h1 className={marca?.logo_url && marca.logo_forma === 'libre' ? 'sr-only' : marca?.logo_url ? 'text-lg font-light uppercase tracking-[.28em] text-rs-lime' : 'text-2xl font-bold text-rs-lime'}>{config.titulo || nombre}</h1>
        {marca?.lema && <p className="mt-1.5 font-serif text-base italic text-rs-text/90">{marca.lema}</p>}
        <p className="mt-1 text-sm text-rs-muted">{pedidos ? 'Carta y pedidos' : 'Carta digital'}</p>
        {pedidos && seguirHref && <a href={seguirHref} className="mt-2 inline-flex min-h-10 items-center gap-1.5 text-sm text-rs-lime underline underline-offset-2"><PackageCheck size={15} />¿Ya pediste? Seguí tu pedido</a>}
        {config.mensaje && <p className="mx-auto mt-3 max-w-xl whitespace-pre-line text-sm">{config.mensaje}</p>}
        {pedidos && !pedidos.recibe && <p role="status" className="mx-auto mt-3 max-w-xl rounded-md border border-rs-warn/40 bg-rs-warn/10 px-3 py-2 text-sm text-rs-warn">Por el momento no estamos tomando pedidos online.{pedidos.mensaje ? ` ${pedidos.mensaje}` : ''}</p>}
        {pedidos?.recibe && !puedePedir && fuera.length > 0 && (
          <p role="status" className="mx-auto mt-3 max-w-xl rounded-md border border-rs-warn/40 bg-rs-warn/10 px-3 py-2 text-sm text-rs-warn">
            {fuera.every((x) => x.motivo === 'fecha') ? 'Hoy no estamos tomando pedidos online.' : 'Ahora estamos fuera del horario de pedidos.'}{fuera[0].proxima ? ` Volvemos a tomar pedidos ${fuera[0].proxima}.` : ''}{pedidos.mensaje_cerrado ? ` ${pedidos.mensaje_cerrado}` : ''}
          </p>
        )}
        {puedePedir && fuera.length > 0 && <p role="status" className="mx-auto mt-3 max-w-xl rounded-md border border-rs-warn/40 bg-rs-warn/10 px-3 py-2 text-sm text-rs-warn">{fuera.map((x) => x.e.etiqueta).join(' y ')} no {fuera.length > 1 ? 'están disponibles' : 'está disponible'} en este momento{fuera[0].proxima ? ` (vuelve ${fuera[0].proxima})` : ''}.</p>}
        {puedePedir && pedidos!.tiempo_estimado && <p className="mt-2 text-xs text-rs-muted">Demora estimada: {pedidos!.tiempo_estimado}</p>}
        {totalProductos > 12 && (
          <div className="relative mx-auto mt-4 max-w-md">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-rs-muted" />
            <input type="search" inputMode="search" enterKeyHint="search" autoComplete="off" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar en la carta" aria-label="Buscar en la carta"
              className="h-11 w-full rounded-full border border-rs-control bg-rs-card pl-10 pr-10 text-base text-rs-text outline-none placeholder:text-rs-muted/70 focus:border-rs-lime/70 focus:ring-2 focus:ring-rs-lime/20 [&::-webkit-search-cancel-button]:hidden" />
            {busqueda && <button type="button" onClick={() => setBusqueda('')} aria-label="Borrar la búsqueda" className="absolute right-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center text-rs-muted"><X size={16} /></button>}
          </div>
        )}
      </header>

      {visibles.length > 1 && (
        <nav aria-label="Categorías" className="sticky top-0 z-10 border-b border-rs-raised bg-rs-header/95 backdrop-blur-md">
          <ul ref={navRef} className="relative mx-auto flex max-w-2xl gap-2 overflow-x-auto px-4 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {visibles.map((c) => (
              <li key={c.id} className="shrink-0">
                <a id={`chip-${c.id}`} href={`#c-${c.id}`} aria-current={activa === c.id ? 'true' : undefined}
                  onClick={(e) => { e.preventDefault(); document.getElementById(`c-${c.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}
                  className={'inline-flex h-10 items-center rounded-full border px-4 text-sm font-medium transition active:scale-[.97] ' + (activa === c.id ? 'border-rs-lime/70 bg-rs-lime/15 text-rs-lime' : 'border-rs-control text-rs-muted hover:border-rs-lime/50 hover:text-rs-lime')}>{c.nombre}</a>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <main className={'mx-auto max-w-2xl px-4 ' + (puedePedir && unidades > 0 ? 'pb-32' : 'pb-16')}>
        {categorias.length === 0 && <p className="py-16 text-center text-sm text-rs-muted">La carta se está actualizando. Volvé en un rato.</p>}
        {categorias.length > 0 && visibles.length === 0 && <p role="status" className="py-16 text-center text-sm text-rs-muted">No encontramos “{busqueda.trim()}” en la carta. Probá con otra palabra.</p>}
        {visibles.map((c) => (
          <section key={c.id} id={`c-${c.id}`} className="scroll-mt-[4.25rem] pt-8">
            <h2 className="text-lg font-bold">{c.nombre}</h2>
            {c.descripcion && <p className="mt-0.5 text-sm text-rs-muted">{c.descripcion}</p>}
            <ul className="mt-3 space-y-3">
              {c.productos.map((p) => {
                const precio = config.mostrar_precios ? textoPrecio(p, config.moneda) : null
                const pedible = puedePedir && p.disponible && (!p.solo_local || mesaPedible)
                return (
                  <li key={p.id} className={'card flex gap-3 p-3 ' + (p.disponible ? '' : 'opacity-55')}>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="font-semibold">{p.nombre}</h3>
                        {!p.disponible && <span className="badge bg-rs-danger/15 text-rs-danger">Agotado</span>}
                        {p.solo_local && <span className="badge bg-rs-lav/15 text-rs-lav" title="No se puede pedir para llevar ni con delivery">Solo en el local</span>}
                        {p.destacado && p.disponible && <span className="badge bg-rs-lime/15 text-rs-lime">Destacado</span>}
                      </div>
                      {p.descripcion && <p className="mt-1 whitespace-pre-line text-sm text-rs-muted">{p.descripcion}</p>}
                      {p.etiquetas.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{p.etiquetas.map((e) => <EtiquetaCarta key={e} clave={e} propias={config.etiquetas} />)}</div>}
                      {p.variantes.length > 0 ? (
                        <ul className="mt-2 space-y-1 text-sm">{p.variantes.map((v) => (
                          <li key={v.nombre} className="flex items-center justify-between gap-3 border-b border-rs-border/60 py-1.5 last:border-0">
                            <span>{v.nombre}{config.mostrar_precios && <>{' '}<span className="ml-2 font-semibold text-rs-lime">{formatearPrecio(v.precio, config.moneda)}</span></>}</span>
                            {pedible && stepper(p, v.nombre, v.precio)}
                          </li>))}</ul>
                      ) : (
                        <div className="mt-2 flex items-center justify-between gap-3">
                          {precio ? <p className="font-semibold text-rs-lime">{precio}</p> : <span />}
                          {pedible && p.precio !== null && stepper(p, null, p.precio)}
                        </div>
                      )}
                    </div>
                    {p.img && <FotoProducto src={p.img} alt={p.nombre} />}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
        {marca && Object.values(marca).some(Boolean) ? (
          <p className="mt-12 flex items-center justify-center gap-1.5 text-xs text-rs-muted">
            {pedidos ? 'Carta y pedidos' : 'Carta digital'} con
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {logoRisto && <img src={logoRisto} alt="" width={18} height={18} className="h-[18px] w-[18px] rounded-md" />}
            <b className="font-semibold text-rs-text">Risto Suite</b>
          </p>
        ) : <p className="mt-12 text-center text-xs text-rs-muted">{pedidos ? 'Carta y pedidos' : 'Carta digital'} · RistoSuite</p>}
      </main>

      {verArriba && !abierto && (
        <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Volver arriba"
          className={'fixed left-4 z-20 grid h-11 w-11 place-items-center rounded-full border border-rs-control bg-rs-header/95 text-rs-lime shadow-lg backdrop-blur-md active:scale-95 ' + (puedePedir && unidades > 0 ? 'bottom-[calc(env(safe-area-inset-bottom)+5.25rem)]' : 'bottom-[calc(env(safe-area-inset-bottom)+1.25rem)]')}><ArrowUp size={18} /></button>
      )}

      {puedePedir && unidades > 0 && !abierto && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-rs-control bg-rs-header/95 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md">
          <button type="button" onClick={() => { setExito(null); setAbierto(true) }} className="mx-auto flex h-12 w-full max-w-2xl items-center justify-between rounded-rs bg-rs-lime px-4 font-semibold text-rs-on-lime shadow-[0_0_24px_-4px_rgba(200,230,43,.55)]">
            <span className="inline-flex items-center gap-2"><ShoppingBag size={18} />Ver mi pedido <span className="rounded-full bg-rs-on-lime/15 px-2 text-sm tabular-nums">{unidades}</span></span>
            <span className="tabular-nums">{dinero(subtotal, config.moneda)}</span>
          </button>
        </div>
      )}
      {abierto && pedidos && (
        <Pedido soloLocal={soloLocalIds} slug={slug} nombre={nombre} pedidos={pedidos} cfg={cfgPed!} pub={pedidos.medios} abiertas={abiertas} moneda={config.moneda} lineas={lineas} subtotal={subtotal} exito={exito}
          onCerrar={() => setAbierto(false)} onVaciar={() => { setCarrito({}); setAbierto(false) }} onCambiar={(l, d) => setCarrito((c) => { const k = clave(l.producto_id, l.variante), n = Math.max(0, Math.min(99, (c[k]?.cantidad ?? 0) + d)); const { [k]: _q, ...resto } = c; void _q; return n === 0 ? resto : { ...resto, [k]: { ...l, cantidad: n } } })}
          onExito={(r) => { setExito(r); setCarrito({}) }} />
      )}
    </div>
  )
}

function Pedido({ soloLocal, slug, nombre, pedidos, cfg, pub, abiertas, moneda, lineas, subtotal, exito, onCerrar, onVaciar, onCambiar, onExito }: {
  soloLocal: Set<string>; slug: string; nombre: string; pedidos: PedidosPublicos; cfg: ConfigPedidos; pub: PedidosPublicos['medios']; abiertas: EntregaPedido[]; moneda: string; lineas: Linea[]; subtotal: number; exito: Extract<ResultadoPedidoPublico, { ok: true }> | null
  onCerrar: () => void; onVaciar: () => void; onCambiar: (l: Linea, d: number) => void; onExito: (r: Extract<ResultadoPedidoPublico, { ok: true }>) => void
}) {
  const sinTipo = abiertas.length === 0
  const mesaUrl = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('mesa') ?? '' : ''
  const [tipo, setTipo] = useState<string>((mesaUrl && abiertas.find((e) => e.base === 'mesa')?.clave) || abiertas[0]?.clave || '')
  const [form, setForm] = useState({ nombre: '', apellido: '', telefono: '', cumple_dia: '', cumple_mes: '', cumple_anio: '', direccion: '', mesa: abiertas.some((e) => e.base === 'mesa') ? mesaUrl : '', medio_pago: mediosDisponibles(cfg, (mesaUrl && abiertas.find((e) => e.base === 'mesa')) || abiertas[0] || { medios: null })[0]?.clave ?? '', observaciones: '', web: '' })
  const [error, setError] = useState<string | null>(null)
  const [pend, start] = useTransition()
  const [codigo, setCodigo] = useState('')
  const [vista, setVista] = useState<Extract<VistaPreviaPedido, { ok: true }> | null>(null)
  const [textoWA, setTextoWA] = useState('')
  const [pendiente, setPendiente] = useState<Extract<ResultadoSolicitudPedido, { ok: true }> | null>(null)   // pedido en espera del mensaje de WhatsApp
  const confirmaWA = pedidos.confirmar_whatsapp
  const arriba = useRef<HTMLDivElement>(null)
  const ent = abiertas.find((e) => e.clave === tipo) ?? abiertas[0]
  const base = ent?.base ?? 'retiro'
  const envio = ent ? costoEnvioFinal(ent, subtotal) : 0
  const soloEnLocal = base === 'mesa' ? [] : lineas.filter((l) => soloLocal.has(l.producto_id))   // productos que no se pueden pedir con esta entrega
  const medios = ent ? mediosDisponibles(cfg, ent) : []
  const medioElegido = pub.find((m) => m.clave === form.medio_pago)
  // si cambia la forma de entrega (o se cierra una por horario), el tipo y el medio de pago elegidos siguen siendo válidos
  useEffect(() => { if (!abiertas.some((e) => e.clave === tipo) && abiertas[0]) setTipo(abiertas[0].clave) }, [abiertas.map((e) => e.clave).join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (medios.length && !medios.some((m) => m.clave === form.medio_pago)) setForm((f) => ({ ...f, medio_pago: medios[0].clave })) }, [medios.map((m) => m.clave).join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  // descuentos: se le pregunta al servidor cuánto se descontaría (con lo del carrito, el medio de pago y el cupón) para mostrar el total real antes de confirmar
  const hayDescuentos = pedidos.descuentos.auto || pedidos.descuentos.cupones
  const claveCarrito = lineas.map((l) => `${l.producto_id}|${l.variante ?? ''}|${l.cantidad}`).join(',')
  useEffect(() => {
    if (!hayDescuentos || exito || !lineas.length || !tipo || !form.medio_pago) { setVista(null); return }
    let vivo = true
    const t = setTimeout(async () => {
      const r = await simularPedidoPublico(slug, { tipo, medio_pago: form.medio_pago, codigo, items: lineas.map((l) => ({ producto_id: l.producto_id, variante: l.variante, cantidad: l.cantidad })) })
      if (vivo) setVista(r.ok ? r : null)
    }, 350)
    return () => { vivo = false; clearTimeout(t) }
  }, [hayDescuentos, exito, claveCarrito, tipo, form.medio_pago, codigo]) // eslint-disable-line react-hooks/exhaustive-deps
  const descuento = vista?.descuento ?? 0
  const totalFinal = subtotal - descuento + envio
  const faltaGratis = ent && base === 'delivery' && ent.envio_gratis_desde && ent.costo_envio > 0 && subtotal < ent.envio_gratis_desde ? ent.envio_gratis_desde - subtotal : 0
  const faltaMinimo = pedidos.pedido_minimo > 0 && subtotal < pedidos.pedido_minimo
  const campo = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))
  useEffect(() => { document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = '' } }, [])
  useEffect(() => { arriba.current?.scrollTo({ top: 0 }) }, [exito])

  /** Sitio del negocio de demostración dentro del celular de /demo: el mensaje de WhatsApp no se abre, se le pasa al chat de la pantalla. */
  const demoEnMarco = slug === SLUG_DEMO && typeof window !== 'undefined' && window.parent !== window
  const emularWhatsapp = (texto: string): boolean => {
    if (!demoEnMarco) return false
    window.parent.postMessage({ tipo: 'rs-demo-whatsapp', que: 'pedido', texto }, window.location.origin)
    return true
  }

  const enviar = (e: React.FormEvent) => {
    e.preventDefault(); setError(null)
    if (pedidos.pedir_cumple && !!form.cumple_dia !== !!form.cumple_mes) { setError('Completá el día y el mes del cumpleaños, o dejá los dos vacíos.'); arriba.current?.scrollTo({ top: 0, behavior: 'smooth' }); return }
    if (confirmaWA) {
      start(async () => {
        const r = await crearSolicitudPedidoPublico(slug, { tipo, campana: limpiarCampana(new URLSearchParams(window.location.search).get('c')), codigo, ...form, telefono: '', cumple_anio: form.cumple_dia && form.cumple_mes ? form.cumple_anio : '', nombre: unirNombre(form.nombre, form.apellido), items: lineas.map((l) => ({ producto_id: l.producto_id, variante: l.variante, cantidad: l.cantidad })) })
        if (r.ok) {
          const texto = armarTextoWA({ negocio: nombre, nombre: unirNombre(form.nombre, form.apellido), solicitud: r, form, lineas })
          setTextoWA(texto); setPendiente(r); arriba.current?.scrollTo({ top: 0 })
          if (demoEnMarco) setTimeout(() => emularWhatsapp(texto), 2200)   // en la demo no se abre WhatsApp: el mensaje va al chat de la pantalla (se alcanza a ver «Falta un paso»)
          else window.location.href = `https://wa.me/${r.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`   // como en reservas: abre WhatsApp solo; el modal queda por si vuelve o no se abre
        } else { setError(r.error); arriba.current?.scrollTo({ top: 0, behavior: 'smooth' }) }
      })
      return
    }
    start(async () => {
      const r = await crearPedidoPublico(slug, { tipo, campana: limpiarCampana(new URLSearchParams(window.location.search).get('c')), codigo, ...form, telefono: pedidos.pedir_telefono ? form.telefono : '', cumple_anio: form.cumple_dia && form.cumple_mes ? form.cumple_anio : '', nombre: unirNombre(form.nombre, form.apellido), items: lineas.map((l) => ({ producto_id: l.producto_id, variante: l.variante, cantidad: l.cantidad })) })
      if (r.ok) {
        const texto = pedidos.pedir_telefono ? '' : armarTextoWA({ negocio: nombre, nombre: unirNombre(form.nombre, form.apellido), r, form, lineas })
        setTextoWA(texto); onExito(r)
        if (texto && r.whatsapp) window.location.href = `https://wa.me/${r.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`   // el "último paso" abre WhatsApp solo
      } else { setError(r.error); arriba.current?.scrollTo({ top: 0, behavior: 'smooth' }) }
    })
  }

  const mensajeWA = textoWA || (exito ? `Hola, soy ${unirNombre(form.nombre, form.apellido)}. Hice el pedido #${exito.numero} por ${dinero(exito.total, moneda)} (${exito.entrega_nombre || labelTipo(exito.tipo)}). ¡Gracias!` : '')
  return (
    <div className="fixed inset-0 z-50 flex animate-fade-in items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div role="dialog" aria-modal="true" aria-label="Mi pedido" className="flex max-h-[94dvh] w-full max-w-lg animate-scale-in flex-col rounded-t-rs-lg border border-rs-control bg-rs-card shadow-2xl sm:rounded-rs-lg [&_.input]:text-base sm:[&_.input]:text-sm [&_input.input]:h-11 sm:[&_input.input]:h-9 [&_select.input]:h-11 sm:[&_select.input]:h-9">
        <div className="flex items-center justify-between border-b border-rs-border px-4 py-3"><h2 className="font-bold">{pendiente ? 'Falta un paso' : exito ? '¡Pedido recibido!' : 'Mi pedido'}</h2><button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded-md p-1 text-rs-muted hover:bg-rs-raised hover:text-rs-text"><X size={18} /></button></div>
        <div ref={arriba} className="overflow-y-auto px-4 py-4">
          {pendiente ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-rs-warn/15 text-rs-warn"><MessageCircle size={28} /></div>
              <h3 className="text-xl font-bold">¡Último paso: mandá el mensaje por WhatsApp!</h3>
              <p className="text-sm text-rs-muted">Tu pedido <b className="text-rs-text">todavía no está hecho</b>: queda en espera hasta que nos escribas. Se abre WhatsApp con tu pedido ya escrito: <b className="text-rs-text">enviálo sin cambiarlo</b> (lleva tu código).</p>
              <p className="text-3xl font-bold tracking-widest text-rs-lime" aria-label="Tu código">{pendiente.codigo}</p>
              <div className="card space-y-1 p-4 text-left text-sm">
                {lineas.map((l) => <p key={clave(l.producto_id, l.variante)}>{l.cantidad} x <b>{l.nombre}</b>{l.variante ? ` (${l.variante})` : ''}</p>)}
                <p className="border-t border-rs-border/60 pt-1.5 text-rs-muted">{pendiente.entrega_nombre || labelTipo(pendiente.tipo)} · {labelPago(pendiente.medio_pago, pendiente.medio_pago_nombre)}</p>
                {pendiente.descuento > 0 && <p className="text-rs-ok">Descuento{pendiente.descuento_nombre ? ` “${pendiente.descuento_nombre}”` : ''}: -{dinero(pendiente.descuento, moneda)}</p>}
                <p className="text-base font-bold">Total {dinero(pendiente.total, moneda)}</p>
              </div>
              <a href={`https://wa.me/${pendiente.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(textoWA)}`} onClick={(e) => { if (emularWhatsapp(textoWA)) e.preventDefault() }} className="btn btn-primary h-12 w-full text-base"><MessageCircle size={18} />Enviar por WhatsApp</a>
              <p className="text-xs text-rs-muted">Si WhatsApp no se abrió, tocá el botón. La solicitud espera {pendiente.validez_horas} horas. Cuando recibamos tu mensaje te confirmamos el pedido por WhatsApp.</p>
              <button type="button" onClick={() => setPendiente(null)} className="btn w-full">Volver a mi pedido</button>
              <button type="button" onClick={onVaciar} className="btn w-full">Ya lo envié</button>
            </div>
          ) : exito ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-rs-ok/15 text-rs-ok"><Check size={28} /></div>
              <div><p className="text-3xl font-bold tabular-nums text-rs-lime">#{exito.numero}</p><p className="text-sm text-rs-muted">{nombre} recibió tu pedido · {exito.entrega_nombre || labelTipo(exito.tipo)} · {exito.unidades} producto{exito.unidades === 1 ? '' : 's'}</p></div>
              <p className="text-xl font-bold">{dinero(exito.total, moneda)} <span className="text-sm font-normal text-rs-muted">· {labelPago(exito.medio_pago, exito.medio_pago_nombre)}</span></p>
              {exito.descuento > 0 && <p className="text-sm text-rs-ok">Descuento{exito.descuento_nombre ? ` “${exito.descuento_nombre}”` : ''}: -{dinero(exito.descuento, moneda)}</p>}
              {!pedidos.pedir_telefono && exito.whatsapp && <p className="rounded-md border border-rs-lime/40 bg-rs-lime/10 p-3 text-sm font-medium">Último paso: enviános el pedido por WhatsApp para que lo confirmemos.</p>}
              {exito.tiempo_estimado && <p className="text-sm">Demora estimada: <span className="font-semibold">{exito.tiempo_estimado}</span></p>}
              {exito.instrucciones && <p className="rounded-md bg-rs-raised/50 p-3 text-left text-sm text-rs-muted">{exito.instrucciones}</p>}
              <a href={`${window.location.pathname.replace(/\/$/, '')}/pedido?numero=${exito.numero}`} className="btn w-full">Ver el estado de mi pedido</a>
              {exito.datos_pago && <div className="rounded-md border border-rs-lime/30 bg-rs-lime/5 p-3 text-left text-sm"><p className="font-semibold">Datos para pagar</p><p className="mt-1 whitespace-pre-line text-rs-muted">{exito.datos_pago}</p></div>}
              {exito.mensaje && <p className="whitespace-pre-line text-sm text-rs-muted">{exito.mensaje}</p>}
              {exito.whatsapp && <a href={`https://wa.me/${exito.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(mensajeWA)}`} target="_blank" rel="noopener noreferrer" className="btn btn-primary h-12 w-full text-base">{pedidos.pedir_telefono ? 'Avisar por WhatsApp' : 'Confirmar por WhatsApp'}</a>}
              <button type="button" onClick={onCerrar} className="btn w-full">Volver a la carta</button>
            </div>
          ) : (
            <form onSubmit={enviar} className="space-y-4">
              {error && <p role="alert" className="rounded-md border border-rs-danger/40 bg-rs-danger/10 px-3 py-2 text-sm text-rs-danger">{error}</p>}
              <ul className="divide-y divide-rs-border/60">
                {lineas.map((l) => (
                  <li key={clave(l.producto_id, l.variante)} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="min-w-0"><span className="block truncate font-medium">{l.nombre}</span>{l.variante && <span className="block text-xs text-rs-muted">{l.variante}</span>}<span className="text-xs text-rs-muted">{dinero(l.precio, moneda)} c/u</span></span>
                    <span className="inline-flex shrink-0 items-center gap-1">
                      <button type="button" onClick={() => onCambiar(l, -1)} aria-label={`Quitar uno de ${l.nombre}`} className="grid h-10 w-10 place-items-center rounded-full border border-rs-control"><Minus size={13} /></button>
                      <span className="w-6 text-center font-bold tabular-nums">{l.cantidad}</span>
                      <button type="button" onClick={() => onCambiar(l, 1)} aria-label={`Agregar uno de ${l.nombre}`} className="grid h-10 w-10 place-items-center rounded-full border border-rs-control"><Plus size={13} /></button>
                    </span>
                    <span className="w-20 shrink-0 text-right font-semibold tabular-nums">{dinero(l.precio * l.cantidad, moneda)}</span>
                  </li>
                ))}
              </ul>

              <fieldset><legend className="label">¿Cómo lo querés?</legend>
                <div className="flex flex-wrap gap-2">{abiertas.map((t) => <label key={t.clave} className="flex cursor-pointer items-center rounded-full border border-rs-control px-3.5 py-1.5 text-sm has-[:checked]:border-rs-lime/60 has-[:checked]:bg-rs-lime/10 has-[:checked]:font-semibold"><input type="radio" name="tipo" value={t.clave} checked={tipo === t.clave} onChange={() => setTipo(t.clave)} className="sr-only" />{t.etiqueta}</label>)}</div>
              </fieldset>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 sm:col-span-1"><label className="label" htmlFor="pp_nombre">Nombre {base === 'mesa' ? '' : '*'}</label><input id="pp_nombre" value={form.nombre} onChange={campo('nombre')} maxLength={60} autoComplete="given-name" className="input w-full" required={tipo !== 'mesa'} /></div>
                <div className="col-span-2 sm:col-span-1"><label className="label" htmlFor="pp_apellido">Apellido {base === 'mesa' ? '' : '*'}</label><input id="pp_apellido" value={form.apellido} onChange={campo('apellido')} maxLength={60} autoComplete="family-name" className="input w-full" required={tipo !== 'mesa'} /></div>
                {pedidos.pedir_telefono && !confirmaWA && <div className="col-span-2 sm:col-span-1"><label className="label" htmlFor="pp_tel">Teléfono {base === 'mesa' ? '' : '*'}</label><input id="pp_tel" value={form.telefono} onChange={campo('telefono')} type="tel" inputMode="tel" autoComplete="tel" placeholder="Ej. 341 6582156" className="input w-full" required={tipo !== 'mesa'} /></div>}
                {base === 'delivery' && <div className="col-span-2"><label className="label" htmlFor="pp_dir">Dirección de entrega *</label><input id="pp_dir" value={form.direccion} onChange={campo('direccion')} maxLength={200} autoComplete="street-address" placeholder="Calle, número, piso/depto, referencias" className="input w-full" required /></div>}
                {base === 'mesa' && <div className="col-span-2 sm:col-span-1"><label className="label" htmlFor="pp_mesa">Número de mesa *</label><input id="pp_mesa" value={form.mesa} onChange={campo('mesa')} maxLength={20} className="input w-full" required /></div>}
                {pedidos.pedir_cumple && (
                  <div className="col-span-2" data-cumple-pedido>
                    <span className="label">Tu cumpleaños (opcional)</span>
                    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_5.5rem] gap-2">
                      <select aria-label="Día de cumpleaños" value={form.cumple_dia} onChange={campo('cumple_dia')} className="input w-full"><option value="">Día</option>{Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={String(i + 1)}>{i + 1}</option>)}</select>
                      <select aria-label="Mes de cumpleaños" value={form.cumple_mes} onChange={campo('cumple_mes')} className="input w-full"><option value="">Mes</option>{['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'].map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}</select>
                      <select aria-label="Año de nacimiento" value={form.cumple_anio} onChange={campo('cumple_anio')} className="input w-full"><option value="">Año</option>{Array.from({ length: 101 }, (_, i) => new Date().getFullYear() - i).map((y) => <option key={y} value={String(y)}>{y}</option>)}</select>
                    </div>
                    <p className="mt-1 text-xs text-rs-muted">Recibí un regalo en ese día 🎁</p>
                  </div>
                )}
              </div>
              <fieldset><legend className="label">Forma de pago</legend>
                <div className="flex flex-wrap gap-2">{medios.map((m) => <label key={m.clave} className="flex cursor-pointer items-center rounded-full border border-rs-control px-3.5 py-1.5 text-sm has-[:checked]:border-rs-lime/60 has-[:checked]:bg-rs-lime/10 has-[:checked]:font-semibold"><input type="radio" name="pago" value={m.clave} checked={form.medio_pago === m.clave} onChange={campo('medio_pago')} className="sr-only" />{m.etiqueta}</label>)}</div>
              </fieldset>
              {medioElegido?.aviso && <p className="-mt-2 text-xs text-rs-muted">{medioElegido.aviso}</p>}
              {medioElegido?.tieneDatos && <p className="-mt-2 text-xs text-rs-muted">Al confirmar el pedido te mostramos los datos para pagar.</p>}
              <div><label className="label" htmlFor="pp_obs">Aclaraciones (opcional)</label><textarea id="pp_obs" value={form.observaciones} onChange={campo('observaciones')} maxLength={500} rows={2} placeholder="Alergias, sin cebolla, timbre que no anda…" className="input w-full" /></div>
              {pedidos.descuentos.cupones && (
                <div>
                  <label className="label" htmlFor="pp_cupon">Cupón de descuento (opcional)</label>
                  <input id="pp_cupon" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\s/g, '').slice(0, 30))} maxLength={30} autoCapitalize="characters" autoComplete="off" placeholder="Ej. VERANO10" className="input w-full sm:max-w-xs" />
                  {codigo && vista && <p role="status" className={'mt-1 text-xs ' + (vista.cupon === 'ok' ? 'text-rs-ok' : 'text-rs-warn')}>{vista.cupon === 'ok' ? (vista.cuponUsado ? '¡Cupón aplicado!' : 'Cupón válido, pero ya tenés un descuento mejor aplicado.') : mensajeCupon(vista.cupon)}</p>}
                </div>
              )}
              <input type="text" name="web" value={form.web} onChange={campo('web')} tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />

              <div className="space-y-1 border-t border-rs-border pt-3 text-sm">
                <div className="flex justify-between text-rs-muted"><span>Subtotal</span><span className="tabular-nums">{dinero(subtotal, moneda)}</span></div>
                {descuento > 0 && <div className="flex justify-between text-rs-ok"><span>Descuento{vista?.nombre ? ` · ${vista.nombre}` : ''}</span><span className="tabular-nums">-{dinero(descuento, moneda)}</span></div>}
                {base === 'delivery' && <div className="flex justify-between text-rs-muted"><span>Envío</span><span className="tabular-nums">{envio > 0 ? dinero(envio, moneda) : 'Gratis'}</span></div>}
                {(ent?.tiempo || pedidos.tiempo_estimado) && <p className="text-xs text-rs-muted">Demora estimada: {ent?.tiempo || pedidos.tiempo_estimado}</p>}
                {faltaGratis > 0 && <p className="text-xs text-rs-ok">Sumá {dinero(faltaGratis, moneda)} más y el envío es gratis.</p>}
                <div className="flex justify-between text-lg font-bold"><span>Total</span><span className="tabular-nums text-rs-lime">{dinero(totalFinal, moneda)}</span></div>
              </div>
              {faltaMinimo && <p role="status" className="text-sm text-rs-warn">El pedido mínimo es {dinero(pedidos.pedido_minimo, moneda)}: te faltan {dinero(pedidos.pedido_minimo - subtotal, moneda)}.</p>}
              {soloEnLocal.length > 0 && <p role="alert" className="text-sm text-rs-warn">{soloEnLocal.map((l) => l.nombre).join(', ')} {soloEnLocal.length === 1 ? 'es' : 'son'} solo para consumir en el local: sacalo{soloEnLocal.length === 1 ? '' : 's'} del pedido para continuar.</p>}
              {pedidos.mensaje && <p className="whitespace-pre-line text-xs text-rs-muted">{pedidos.mensaje}</p>}
              <button disabled={pend || lineas.length === 0 || faltaMinimo || soloEnLocal.length > 0} className="btn btn-primary h-12 w-full text-base">{pend ? 'Enviando…' : confirmaWA ? `Continuar y confirmar por WhatsApp · ${dinero(totalFinal, moneda)}` : `Hacer el pedido · ${dinero(totalFinal, moneda)}`}</button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}


/**
 * Mensaje de WhatsApp con el pedido, sin precios (el cliente ve el total en la confirmación que le responde el bot). Sin teléfono (pedido ya hecho) el negocio lo confirma por ahí;
 * con `solicitud` es el mensaje que registra el pedido: lleva "SOLICITUD DE PEDIDO" y, al final, el código que lee el bot.
 */
function armarTextoWA({ negocio, nombre, r, solicitud, form, lineas }: { negocio: string; nombre: string; r?: Extract<ResultadoPedidoPublico, { ok: true }>; solicitud?: Extract<ResultadoSolicitudPedido, { ok: true }>; form: { direccion: string; mesa: string; observaciones: string; cumple_dia: string; cumple_mes: string }; lineas: Linea[] }) {
  const d = (r ?? solicitud)!
  const entrega = d.entrega_nombre || labelTipo(d.tipo)
  const items = lineas.map((l) => `${l.cantidad}x ${l.nombre}${l.variante ? ` (${l.variante})` : ''}`)
  const datosEntrega = [
    `Entrega: ${entrega}${d.tipo === 'delivery' && form.direccion ? ` · ${form.direccion}` : ''}${d.tipo === 'mesa' && form.mesa ? ` · Mesa ${form.mesa}` : ''}`,
    `Medio de pago: ${labelPago(d.medio_pago, d.medio_pago_nombre)}`,
  ]
  const extras = [
    ...(form.cumple_dia && form.cumple_mes ? [`Cumpleaños: ${form.cumple_dia.padStart(2, '0')}-${form.cumple_mes.padStart(2, '0')}`] : []),
    ...(form.observaciones ? [`Comentarios: ${form.observaciones}`] : []),
  ]
  if (!solicitud) return [`Hola ${negocio}, soy ${nombre}. Hice el pedido #${r!.numero}:`, '', ...items, '', ...datosEntrega, ...extras, '', '¿Me lo confirman? ¡Gracias!'].join('\n')
  return [`SOLICITUD DE PEDIDO - ${negocio}`, '', ...items, '', `Nombre: ${nombre}`, '', ...datosEntrega, ...extras, '', `Código: ${solicitud.codigo}`].join('\n')
}
