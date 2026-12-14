import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { turnoDe, turnosGuardados, turnosSinHora, type TurnoElegible } from '@/lib/turnos-web'

/** Los turnos de un negocio que trabaja sin horarios (ver turnosSinHora); null si usa horarios. */
export async function cargarPorTurno(supabase: SupabaseClient, negocioId: string): Promise<TurnoElegible[] | null> {
  const [{ data: cfg }, { data: sedes }] = await Promise.all([
    supabase.from('reservas_web_config').select('turnos').eq('negocio_id', negocioId).maybeSingle(),
    supabase.from('reservas_web_sedes').select('turnos').eq('negocio_id', negocioId),
  ])
  return turnosSinHora([cfg?.turnos, ...(sedes ?? []).map((s) => s.turnos)].flatMap(turnosGuardados))
}

/** Le pone a cada reserva su turno (`turno`), solo en los negocios que trabajan por turno. */
export function conTurno<T extends { hora: string | null; turno_origen?: string | null }>(reservas: T[], porTurno: TurnoElegible[] | null | undefined): (T & { turno?: string | null })[] {
  return porTurno ? reservas.map((r) => ({ ...r, turno: turnoDe(porTurno, r) })) : reservas
}
