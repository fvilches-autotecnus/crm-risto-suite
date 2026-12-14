'use server'

import { createAdminClient } from '@/lib/supabase/server'

/** El aviso de lluvia que corresponde a lo que se está por reservar, o null (la base decide: lugar sin techo y sin cupo bajo techo para ese grupo). */
export async function consultarAvisoLluvia(slug: string, fecha: string, hora: string, personas: number, ubicacion: string, sede = ''): Promise<string | null> {
  if (!/^[a-z0-9-]{1,80}$/.test(slug) || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !/^\d{2}:\d{2}$/.test(hora) || !Number.isInteger(personas)) return null
  const { data, error } = await createAdminClient().rpc('web_aviso_lluvia', { p: { negocio: slug, fecha, hora, personas, ubicacion: String(ubicacion).slice(0, 80), sede } })
  if (error) { console.error(`[reservas-web] web_aviso_lluvia: ${error.message}`); return null }
  return ((data as { aviso?: string | null } | null)?.aviso) ?? null
}
