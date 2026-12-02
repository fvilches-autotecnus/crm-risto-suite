'use server'

import { revalidatePath } from 'next/cache'
import { getContexto } from '@/lib/context'
import { createAdminClient } from '@/lib/supabase/server'
import { ERRORES_CONEXION, textoASesiones, type RespuestaConexion } from '@/lib/conexion'
import { llamarConexion } from '@/lib/conexion-servidor'
import type { ActionResult } from './actions'

export type ResultadoAccionConexion = { ok: true; data: RespuestaConexion } | { ok: false; error: string; estado?: string; codigo: string }

/** Permiso (encargado o superior) y que la sesión sea realmente una de este negocio: el nombre que manda el navegador no se usa sin comprobarlo. */
async function verificar(sesion: string): Promise<{ ok: true } | { ok: false; error: string; codigo: string }> {
  const ctx = await getContexto()
  if (!ctx.puedeReconectar) return { ok: false, codigo: 'sin_permiso', error: ERRORES_CONEXION.sin_permiso }
  if (!ctx.sesionesWaha.some((s) => s.sesion === sesion)) return { ok: false, codigo: 'datos_invalidos', error: ERRORES_CONEXION.datos_invalidos }
  return { ok: true }
}

async function ejecutar(accion: 'consultar' | 'reiniciar', sesion: string): Promise<ResultadoAccionConexion> {
  const v = await verificar(String(sesion))
  if (!v.ok) return v
  const r = await llamarConexion(accion, String(sesion))
  if (r.ok) return r
  return { ok: false, codigo: r.error, estado: r.estado, error: ERRORES_CONEXION[r.error] ?? ERRORES_CONEXION.sin_respuesta }
}

/** Estado de la conexión (y el QR si está esperando el escaneo). Solo lectura: no cambia nada en WhatsApp. */
export async function consultarConexion(sesion: string): Promise<ResultadoAccionConexion> {
  return ejecutar('consultar', sesion)
}

/** Pide un QR nuevo: reinicia la sesión SOLO si está caída (n8n lo vuelve a comprobar y rechaza si está conectada o arrancando). */
export async function reiniciarConexion(sesion: string): Promise<ResultadoAccionConexion> {
  return ejecutar('reiniciar', sesion)
}

/** Asigna al negocio las sesiones de WhatsApp (WAHA) que puede reconectar desde la pestaña Conexión. Solo Autotecnus; vacío = quita la pestaña. */
export async function guardarSesionesWaha(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const ctx = await getContexto()
  if (!ctx.esSuperadmin) return { ok: false, error: 'Solo un superadmin puede asignar las conexiones de WhatsApp' }
  const r = textoASesiones(String(fd.get('sesiones') ?? ''))
  if ('error' in r) return { ok: false, error: r.error }
  const admin = createAdminClient()
  const { data: actual, error: e1 } = await admin.from('negocios').select('modulos').eq('id', ctx.negocio.id).single()
  if (e1 || !actual) return { ok: false, error: 'No se pudo leer el negocio' }
  const modulos = { ...(actual.modulos as Record<string, unknown>) }
  if (r.sesiones.length === 0) delete modulos.waha_sesiones
  else modulos.waha_sesiones = r.sesiones
  const { error } = await admin.from('negocios').update({ modulos }).eq('id', ctx.negocio.id)
  if (error) return { ok: false, error: 'No se pudo guardar' }
  revalidatePath('/', 'layout')
  return { ok: true }
}
