'use client'

import { useTransition } from 'react'
import { Play, Trash2, UserCheck } from 'lucide-react'
import { agregarNumeroHabilitado, quitarNumeroHabilitado } from '@/app/(panel)/solo-numeros-actions'
import { reactivarChat } from '@/app/(panel)/pausados-actions'
import type { ActionResult } from '@/app/(panel)/actions'
import { useToast } from '@/components/feedback'
import { TelefonoInput } from '@/components/inputs'
import TelefonoWA from '@/components/telefono-wa'
import { EstadoVacio } from '@/components/ui'
import { useAccionFormulario } from '@/components/use-accion-formulario'

export interface Exceptuado { numero: string; nombre: string | null; pausadoId: string | null }

/** Con el bot apagado: los chats a los que les sigue contestando. */
export default function ChatsExceptuados({ filas, puedeEditar }: { filas: Exceptuado[]; puedeEditar: boolean }) {
  const toast = useToast()
  const [pending, start] = useTransition()
  const { pending: agregando, formProps } = useAccionFormulario(async (prev, fd) => {
    const r = await agregarNumeroHabilitado(prev, fd)
    if (!r.ok) toast({ tipo: 'error', texto: r.error ?? 'No se pudo agregar' })
    return r
  }, { okTexto: 'Chat exceptuado' })
  const correr = (fn: () => Promise<ActionResult>, ok: string) => start(async () => { const r = await fn(); toast(r.ok ? { texto: ok } : { tipo: 'error', texto: r.error ?? 'No se pudo guardar' }) })

  return (
    <div className="space-y-4">
      {puedeEditar && (
        <form {...formProps} className="card flex flex-wrap items-end gap-2 p-4">
          <div className="min-w-0 max-w-sm flex-1"><TelefonoInput key={filas.length} name="telefono" label="Exceptuar un número" /></div>
          <button type="submit" disabled={agregando} className="btn btn-primary shrink-0">Agregar</button>
        </form>
      )}
      {filas.length === 0
        ? <div className="card"><EstadoVacio icono={<UserCheck size={26} />} titulo="No hay chats exceptuados" texto="El bot está apagado y no le contesta a nadie. Agregá un número para que a ese sí le conteste." /></div>
        : (
          <ul className="card divide-y divide-rs-border/60">
            {filas.map((f) => (
              <li key={f.numero} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4">
                <div className="min-w-0">
                  <p className="font-medium">{f.nombre ?? 'Sin nombre'}</p>
                  <p className="text-sm tabular-nums text-rs-muted"><TelefonoWA tel={f.numero} /></p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {f.pausadoId
                    ? <><span className="badge bg-rs-warn/15 text-rs-warn" title="Está pausado: el bot no le contesta hasta que lo reactives">En pausa</span><button type="button" disabled={pending} onClick={() => correr(() => reactivarChat(f.pausadoId!), 'Chat reactivado')} className="btn btn-sm btn-primary"><Play size={13} />Reactivar</button></>
                    : <span className="badge bg-rs-ok/15 text-rs-ok">El bot le contesta</span>}
                  {puedeEditar && <button type="button" disabled={pending} onClick={() => correr(() => quitarNumeroHabilitado(f.numero), 'Quitado de la lista')} className="btn btn-sm btn-danger" aria-label={`Quitar ${f.numero} de los exceptuados`}><Trash2 size={13} />Quitar</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
    </div>
  )
}
