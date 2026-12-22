import 'server-only'
import { createAdminClient } from '@/lib/supabase/server'
import { DIAS_GUARDADO, MAX_BYTES_ARCHIVO, MAX_BYTES_GUARDADO, MAX_COMPROBANTES } from '@/lib/comprobantes-limites'

/**
 * Comprobantes de seña: van al bucket PRIVADO «comprobantes», en `<negocio>/<reserva>/<uuid>.<ext>`.
 * Solo el servidor lee y escribe ahí; para verlos se pide un enlace firmado que vence (app/comprobante/[id]).
 */
const BUCKET = 'comprobantes'
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }

export function revisarComprobante(f: File): string | null {
  if (!EXT[f.type]) return 'El comprobante tiene que ser una imagen (JPG, PNG, WEBP) o un PDF'
  if (f.size > MAX_BYTES_ARCHIVO) return 'El comprobante pesa más de 3,5 MB'
  return null
}

/** Revisa los archivos nuevos de un guardado: cada uno, el total y cuántos quedarían en la reserva. */
export function revisarComprobantes(nuevos: File[], yaTiene: number): string | null {
  for (const f of nuevos) { const e = revisarComprobante(f); if (e) return e }
  if (yaTiene + nuevos.length > MAX_COMPROBANTES) return `Una reserva puede tener hasta ${MAX_COMPROBANTES} comprobantes`
  if (nuevos.reduce((s, f) => s + f.size, 0) > MAX_BYTES_GUARDADO) return 'Los archivos nuevos pesan más de 3,5 MB juntos. Guardá estos y subí el resto después.'
  return null
}

export async function subirComprobante(negocioId: string, reservaId: string, f: File): Promise<string | null> {
  const path = `${negocioId}/${reservaId}/${crypto.randomUUID()}.${EXT[f.type]}`
  const { error } = await createAdminClient().storage.from(BUCKET).upload(path, Buffer.from(await f.arrayBuffer()), { contentType: f.type, upsert: false })
  return error ? null : path
}

/** Solo borra archivos del negocio que lo pide. Si no se pudo, queda huérfano: no afecta a nadie. */
export async function borrarComprobante(path: string | null | undefined, negocioId: string) {
  if (!path || !path.startsWith(negocioId + '/')) return
  try { await createAdminClient().storage.from(BUCKET).remove([path]) } catch { /* huérfano */ }
}

export async function enlaceComprobante(path: string, negocioId: string): Promise<string | null> {
  if (!path.startsWith(negocioId + '/')) return null
  const { data } = await createAdminClient().storage.from(BUCKET).createSignedUrl(path, 300)
  return data?.signedUrl ?? null
}

/**
 * Borra los archivos de los comprobantes de las reservas cuya fecha pasó hace más de `DIAS_GUARDADO` días (también las eliminadas).
 * Primero se borra el archivo y recién después se vacía la lista de la reserva: si algo falla, se reintenta al día siguiente.
 */
export async function limpiarComprobantesVencidos(): Promise<{ reservas: number; archivos: number }> {
  const sb = createAdminClient()
  const hoy = new Date(Date.now() - 3 * 3600_000)   // fecha de Argentina; con 7 días de margen, una hora de diferencia no importa
  const corte = new Date(hoy.getTime() - DIAS_GUARDADO * 86400_000).toISOString().slice(0, 10)
  let reservas = 0, archivos = 0
  for (let vuelta = 0; vuelta < 20; vuelta++) {
    const { data } = await sb.from('reservas').select('id, comprobantes').lt('fecha', corte).not('comprobantes', 'eq', '{}').limit(100)
    if (!data?.length) break
    for (const r of data) {
      const rutas = (r.comprobantes as string[]) ?? []
      if (rutas.length) { const { error } = await sb.storage.from(BUCKET).remove(rutas); if (error) continue }
      const { error } = await sb.from('reservas').update({ comprobantes: [], comprobante_path: null }).eq('id', r.id)
      if (!error) { reservas++; archivos += rutas.length }
    }
    if (data.length < 100) break
  }
  return { reservas, archivos }
}
