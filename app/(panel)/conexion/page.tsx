import { redirect } from 'next/navigation'
import { Smartphone } from 'lucide-react'
import { ConexionLista } from '@/components/conexion-ui'
import SoloNumerosCard from '@/components/solo-numeros'
import { haySoloNumeros, leerSoloNumeros } from '@/lib/solo-numeros'
import { getContexto } from '@/lib/context'
import { ERRORES_CONEXION } from '@/lib/conexion'
import { llamarConexion } from '@/lib/conexion-servidor'
import type { ResultadoAccionConexion } from '../conexion-actions'

export default async function ConexionPage() {
  const ctx = await getContexto()
  if (!ctx.puedeReconectar) redirect('/')   // solo negocios con sesiones asignadas y roles de encargado para arriba

  // Estado inicial de cada sesión (solo lectura), así la pantalla abre ya con el estado y no parpadea.
  const inicial: Record<string, ResultadoAccionConexion | null> = {}
  await Promise.all(ctx.sesionesWaha.map(async (s) => {
    const r = await llamarConexion('consultar', s.sesion)
    inicial[s.sesion] = r.ok ? r : { ok: false, codigo: r.error, estado: r.estado, error: ERRORES_CONEXION[r.error] ?? ERRORES_CONEXION.sin_respuesta }
  }))

  return (
    <div className="space-y-5">
      <div className="animate-fade-up">
        <h1 className="flex items-center gap-2 text-xl font-bold sm:text-2xl"><Smartphone className="text-rs-lime" size={22} />Conexión</h1>
        <p className="text-sm text-rs-muted">{ctx.negocio.nombre} · el WhatsApp que usa el bot. Si se desconecta, lo volvés a vincular desde acá con un código QR.</p>
      </div>
      <ConexionLista sesiones={ctx.sesionesWaha} inicial={inicial} />
      {ctx.sinRestriccionSede && haySoloNumeros(ctx.negocio.modulos) && <SoloNumerosCard {...leerSoloNumeros(ctx.negocio.modulos)} />}
    </div>
  )
}
