import { cargarPorTurno } from '@/lib/turnos-servidor'
import { redirect } from 'next/navigation'
import ShowsAdmin from '@/components/shows-ui'
import { getContexto } from '@/lib/context'
import { hoyEn } from '@/lib/fechas'
import type { Show } from '@/lib/shows'

export default async function ShowsPage() {
  const ctx = await getContexto()
  if (!ctx.modulosActivos.shows) redirect('/')
  const { supabase, negocio } = ctx
  const [{ data: shows }, { data: ubic }, { data: cfg }, { data: sedes }, { data: tipos }] = await Promise.all([
    supabase.from('shows').select('id, titulo, descripcion, imagen_path, fecha, hora, ubicacion_id, modalidad, enlace, visible, turnos, tipo, tipos').eq('negocio_id', negocio.id).order('fecha').order('hora').limit(2000),
    supabase.from('ubicaciones').select('id, nombre').eq('negocio_id', negocio.id).eq('activo', true).order('orden').order('nombre'),
    supabase.from('reservas_web_config').select('turnos').eq('negocio_id', negocio.id).maybeSingle(),
    supabase.from('reservas_web_sedes').select('turnos').eq('negocio_id', negocio.id),
    supabase.from('reserva_tipos').select('clave, etiqueta').eq('negocio_id', negocio.id).eq('activo', true).order('orden'),
  ])
  // los turnos del sitio de reservas (los del negocio y los de cada sede), sin repetir
  const turnos: string[] = []
  for (const l of [cfg?.turnos, ...(sedes ?? []).map((s) => s.turnos)]) for (const t of Array.isArray(l) ? l : []) { const n = String((t as { nombre?: unknown })?.nombre ?? '').trim(); if (n && !turnos.some((x) => x.toLowerCase() === n.toLowerCase())) turnos.push(n) }
  return (
    <ShowsAdmin
      sinHoras={!!(await cargarPorTurno(supabase, negocio.id))}
      shows={(shows ?? []) as Show[]} ubicaciones={ubic ?? []} turnosSitio={turnos} tipos={tipos ?? []} slug={negocio.slug} negocio={negocio.nombre} hoy={hoyEn(negocio.zona_horaria)}
      puedeEscribir={ctx.puedeEscribir} puedeEliminar={ctx.puedeAdministrar}
    />
  )
}
