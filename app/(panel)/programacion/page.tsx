import { redirect } from 'next/navigation'
import CalendarioProgramacion from '@/components/calendario-programacion'
import { getContexto } from '@/lib/context'
import { hoyEn, sumarDias } from '@/lib/fechas'
import { cargarCalendario } from '../programacion-actions'

export default async function ProgramacionPage() {
  const ctx = await getContexto()
  if (!ctx.modulosActivos.reservas || !ctx.puedeAdministrar) redirect('/')
  const hoy = hoyEn(ctx.negocio.zona_horaria)
  const desde = hoy.slice(0, 8) + '01'
  const siguiente = sumarDias(desde, 32).slice(0, 8) + '01'
  const hasta = sumarDias(siguiente, -1)
  const sede = ctx.sede?.id ?? null
  const [inicial, { data: tipos }] = await Promise.all([
    cargarCalendario(desde, hasta, sede),
    ctx.supabase.from('reserva_tipos').select('clave, etiqueta, orden').eq('negocio_id', ctx.negocio.id).eq('activo', true).order('orden').order('clave'),
  ])
  return (
    <CalendarioProgramacion
      hoy={hoy} desde={desde} hasta={hasta} sedeInicial={sede} sedes={ctx.sedes.map((s) => ({ id: s.id, nombre: s.nombre }))}
      tipos={(tipos ?? []).map((t) => ({ clave: t.clave as string, etiqueta: t.etiqueta as string }))}
      inicial={inicial.ok ? inicial : null} errorInicial={inicial.ok ? null : inicial.error} negocio={ctx.negocio.nombre}
    />
  )
}
