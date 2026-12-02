import 'server-only'
import type { RespuestaConexion } from '@/lib/conexion'

/**
 * Habla con el webhook de n8n «CRM - Conexión de WhatsApp (WAHA)»: WAHA solo es alcanzable desde adentro de n8n, no desde Vercel.
 * La URL y el secreto son variables de entorno del servidor (WAHA_CONEXION_URL, WAHA_CONEXION_SECRET): nada de esto viaja al navegador.
 * El nombre de la sesión sale siempre del negocio (nunca de lo que mande el navegador); n8n además solo reinicia sesiones caídas.
 */
export type ResultadoConexion = { ok: true; data: RespuestaConexion } | { ok: false; error: string; estado?: string }

export async function llamarConexion(accion: 'consultar' | 'reiniciar', sesion: string): Promise<ResultadoConexion> {
  const url = process.env.WAHA_CONEXION_URL
  const secreto = process.env.WAHA_CONEXION_SECRET
  if (!url || !secreto) return { ok: false, error: 'no_configurado' }
  let r: Response
  try {
    r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Conexion-Secret': secreto },
      body: JSON.stringify({ accion, sesion }),
      cache: 'no-store',
      signal: AbortSignal.timeout(28_000),
    })
  } catch { return { ok: false, error: 'sin_respuesta' } }
  if (!r.ok) return { ok: false, error: 'sin_respuesta' }
  let j: Record<string, unknown>
  try { j = (await r.json()) as Record<string, unknown> } catch { return { ok: false, error: 'sin_respuesta' } }
  const texto = (v: unknown) => (typeof v === 'string' && v ? v : null)
  const estado = texto(j.estado) ?? 'DESCONOCIDO'
  if (j.ok !== true) return { ok: false, error: texto(j.error) ?? 'sin_respuesta', estado: texto(j.estado) ?? undefined }
  const qr = texto(j.qr)
  return { ok: true, data: {
    estado,
    numero: texto(j.numero),
    nombre: texto(j.nombre),
    // el QR es una imagen PNG en base64; cualquier otra cosa no se muestra
    qr: qr && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(qr) && qr.length < 60_000 ? qr : null,
    reiniciada: j.reiniciada === true,
  } }
}
