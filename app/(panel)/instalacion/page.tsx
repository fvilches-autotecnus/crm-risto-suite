import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { getContexto } from '@/lib/context'
import AutoRefrescar from '@/components/auto-refrescar'
import { Configuracion } from '../configuracion/contenido'

/**
 * Guía de instalación asistida (solo superadmin): una pregunta o tema por pantalla. Cada pantalla muestra la MISMA sección de Configuración
 * (mismos formularios, mismas validaciones y mismos permisos), así que lo que se guarda acá es exactamente lo que se guardaría allá.
 * El estado de cada paso sale de los datos del negocio (no hay nada que marcar a mano): se puede cortar y retomar cuando se quiera.
 */
interface Paso { id: string; seccion: string; titulo: string; pregunta: string; ayuda: string }
const PASOS: Paso[] = [
  { id: 'ubicaciones', seccion: 'ubicaciones', titulo: 'Ubicaciones', pregunta: '¿Qué lugares tiene el local?', ayuda: 'Agregá o sacá las zonas donde se sienta la gente (salón, patio, vereda…). Después se usan para el aforo, para elegir dónde reservar y para bloquear sectores.' },
  { id: 'aforo', seccion: 'aforo', titulo: 'Aforo', pregunta: '¿Cuántas personas entran?', ayuda: 'Poné el total por día y, si querés, un máximo por ubicación (y por franja horaria o día). Con eso el sitio y el bot dejan de ofrecer lugares cuando se llena.' },
  { id: 'reglas', seccion: 'reservas-web', titulo: 'Reglas del sitio', pregunta: '¿Cómo reservan tus clientes?', ayuda: 'Mínimo y máximo de personas por reserva, cantidades que se atienden por orden de llegada (ej. 3), cuántos días hacia adelante y con cuánta anticipación, y los horarios. Prendé el sitio cuando esté todo listo.' },
  { id: 'apertura', seccion: 'calendario', titulo: 'Días de apertura', pregunta: '¿Qué días abre?', ayuda: 'Si no abre todos los días, el sitio y el bot solo ofrecen los días habituales. Las semanas especiales se suman como días extra.' },
  { id: 'bloqueos', seccion: 'bloqueos', titulo: 'Fechas bloqueadas', pregunta: '¿Hay días o franjas en las que no se reserva?', ayuda: 'Feriados, eventos privados o un sector en refacción (con o sin fecha de fin). Es opcional: podés dejarlo vacío.' },
  { id: 'tipos', seccion: 'tipos', titulo: 'Tipos de reserva', pregunta: '¿Qué tipos de reserva ofrecés?', ayuda: 'Común, cumpleaños, cena show… Cambiás el nombre, el orden y cuáles están activos.' },
  { id: 'confirmacion', seccion: 'confirmacion', titulo: 'Confirmación', pregunta: '¿Las reservas se confirman solas?', ayuda: 'Elegí si las que llegan por el sitio o el bot quedan confirmadas o esperan a que un asesor las confirme, y las excepciones por cantidad, tipo o día.' },
  { id: 'whatsapp', seccion: 'funciones', titulo: 'WhatsApp y módulos', pregunta: '¿Qué número de WhatsApp usa y qué funciones tiene?', ayuda: 'Las sesiones de WhatsApp del negocio y los módulos que se prenden o apagan.' },
]

export default async function InstalacionPage({ searchParams }: { searchParams: Promise<{ paso?: string }> }) {
  const ctx = await getContexto()
  if (!ctx.esSuperadmin) redirect('/')
  const sp = await searchParams
  const i = Math.max(0, PASOS.findIndex((p) => p.id === sp.paso))
  const paso = PASOS[i]
  const { supabase, negocio } = ctx
  const n = negocio.id
  const cuenta = async (tabla: string) => { const { count } = await supabase.from(tabla).select('id', { count: 'exact', head: true }).eq('negocio_id', n); return count ?? 0 }
  const [ubic, aforos, web, apertura] = await Promise.all([
    cuenta('ubicaciones'),
    cuenta('aforos'),
    supabase.from('reservas_web_config').select('activo, horarios').eq('negocio_id', n).maybeSingle(),
    supabase.from('reservas_dias_apertura').select('negocio_id', { count: 'exact', head: true }).eq('negocio_id', n),
  ])
  const listo: Record<string, boolean | null> = {
    ubicaciones: ubic > 0,
    aforo: aforos > 0 || negocio.aforo_maximo_reservas != null,
    reglas: !!web.data?.activo && ((web.data?.horarios as string[] | null)?.length ?? 0) > 0,
    apertura: (apertura.count ?? 0) > 0,
    bloqueos: null, tipos: null, confirmacion: null,
    whatsapp: !!negocio.whatsapp_nro,
  }
  const hecho = PASOS.filter((p) => listo[p.id] === true).length
  const con = PASOS.filter((p) => listo[p.id] !== null).length
  const href = (id: string) => `/instalacion?paso=${id}`
  const ant = PASOS[i - 1], sig = PASOS[i + 1]

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">Instalación guiada</h1>
          <p className="text-sm text-rs-muted">{negocio.nombre} · {hecho} de {con} pasos con datos cargados. Cada pantalla guarda sola: podés saltar, cortar y volver cuando quieras.</p>
        </div>
        <Link href="/configuracion" className="btn btn-sm">Ir a Configuración completa</Link>
      </header>

      <nav aria-label="Pasos" className="card flex flex-wrap gap-1.5 p-3">
        {PASOS.map((p, k) => (
          <Link key={p.id} href={href(p.id)} aria-current={k === i ? 'step' : undefined}
            className={'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ' + (k === i ? 'border-rs-lime/70 bg-rs-lime/10 text-rs-lime' : 'border-rs-border text-rs-muted hover:border-rs-lime/40')}>
            {listo[p.id] === true ? <Check size={12} className="text-rs-lime" aria-label="con datos" /> : <span className="tabular-nums">{k + 1}</span>}
            {p.titulo}
          </Link>
        ))}
      </nav>

      <section className="card p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-rs-muted">Paso {i + 1} de {PASOS.length} · {paso.titulo}</p>
        <h2 className="mt-1 text-lg font-bold">{paso.pregunta}</h2>
        <p className="mt-1 text-sm text-rs-muted">{paso.ayuda}</p>
      </section>

      <AutoRefrescar>
        <Configuracion key={paso.id} searchParams={Promise.resolve({})} solo={[paso.seccion]} />
      </AutoRefrescar>

      <footer className="card flex items-center justify-between gap-2 p-3">
        {ant ? <Link href={href(ant.id)} className="btn btn-sm"><ChevronLeft size={14} /> {ant.titulo}</Link> : <span />}
        {sig
          ? <Link href={href(sig.id)} className="btn btn-sm btn-primary">{listo[paso.id] === true ? 'Seguir' : 'Saltar'} · {sig.titulo} <ChevronRight size={14} /></Link>
          : <Link href="/" className="btn btn-sm btn-primary">Terminar</Link>}
      </footer>
    </div>
  )
}
