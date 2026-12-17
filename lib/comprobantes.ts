import 'server-only'
import { createAdminClient } from '@/lib/supabase/server'

/**
 * Comprobantes de seña: van al bucket PRIVADO «comprobantes», en `<negocio>/<reserva>/<uuid>.<ext>`.
 * Solo el servidor lee y escribe ahí; para verlos se pide un enlace firmado que vence (app/comprobante/[id]).
 */
const BUCKET = 'comprobantes'
const MAX = 3.5 * 1024 * 1024   // el formulario entero no puede pasar de 4 MB (next.config)
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }

export function revisarComprobante(f: File): string | null {
  if (!EXT[f.type]) return 'El comprobante tiene que ser una imagen (JPG, PNG, WEBP) o un PDF'
  if (f.size > MAX) return 'El comprobante pesa más de 3,5 MB'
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
