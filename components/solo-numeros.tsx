'use client'

import { useTransition } from 'react'
import { X } from 'lucide-react'
import { activarSoloNumeros, agregarNumeroHabilitado, quitarNumeroHabilitado } from '@/app/(panel)/solo-numeros-actions'
import type { ActionResult } from '@/app/(panel)/actions'
import { useConfirm, useToast } from '@/components/feedback'
import { TelefonoInput } from '@/components/inputs'
import { useAccionFormulario } from '@/components/use-accion-formulario'

/** Lo inverso de los chats pausados: encendido, el bot solo contesta a los números de la lista. */
export default function SoloNumerosCard({ activo, numeros }: { activo: boolean; numeros: string[] }) {
  const toast = useToast()
  const confirmar = useConfirm()
  const [pending, start] = useTransition()
  const { pending: agregando, formProps } = useAccionFormulario(async (prev, fd) => {
    const r = await agregarNumeroHabilitado(prev, fd)
    if (!r.ok) toast({ tipo: 'error', texto: r.error ?? 'No se pudo agregar' })
    return r
  }, { reiniciar: true, okTexto: 'Número agregado' })
  const correr = (fn: () => Promise<ActionResult>, ok: string) => start(async () => { const r = await fn(); toast(r.ok ? { texto: ok } : { tipo: 'error', texto: r.error ?? 'No se pudo guardar' }) })

  const cambiar = async () => {
    const texto = activo
      ? { titulo: '¿Volver a contestar a todos?', texto: 'El bot va a responder a cualquiera que escriba a este WhatsApp.', confirmar: 'Contestar a todos' }
      : { titulo: '¿Contestar solo a estos números?', texto: numeros.length ? 'El bot deja de responder a todos los demás hasta que lo apagues.' : 'Todavía no hay ningún número en la lista: el bot no le va a contestar a nadie hasta que agregues uno.', confirmar: 'Encender' }
    if (await confirmar(texto)) correr(() => activarSoloNumeros(!activo), activo ? 'El bot vuelve a contestar a todos' : 'El bot contesta solo a la lista')
  }

  return (
    <section className={'card space-y-3 p-4 ' + (activo ? 'border-rs-warn/60' : '')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">Contestar solo a estos números</h2>
          <p className="text-sm text-rs-muted">
            {activo ? <span className="text-rs-warn">Encendido: el bot ignora a todos los que no están en la lista.</span> : 'Apagado: el bot contesta a todos. Encendelo para probarlo sin que responda a los clientes.'}
          </p>
        </div>
        <button type="button" role="switch" aria-checked={activo} aria-label="Contestar solo a estos números" disabled={pending} onClick={() => void cambiar()} className={'relative h-7 w-12 shrink-0 rounded-full transition-colors ' + (activo ? 'bg-rs-lime' : 'bg-rs-control')}>
          <span className={'absolute top-1 h-5 w-5 rounded-full bg-black/80 transition-all ' + (activo ? 'left-6' : 'left-1')} />
        </button>
      </div>
      {numeros.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {numeros.map((n) => (
            <li key={n} className="inline-flex items-center gap-1.5 rounded-full border border-rs-control py-1 pl-3 pr-1.5 text-sm tabular-nums">
              +{n}
              <button type="button" disabled={pending} onClick={() => correr(() => quitarNumeroHabilitado(n), 'Número quitado')} aria-label={`Quitar ${n} de la lista`} title="Quitar de la lista" className="rounded-full p-1 text-rs-muted hover:bg-rs-danger/15 hover:text-rs-danger"><X size={13} /></button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-rs-muted">Todavía no hay números en la lista.</p>}
      <form {...formProps} className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 max-w-sm flex-1"><TelefonoInput key={numeros.length} name="telefono" label="Agregar número" /></div>
        <button type="submit" disabled={agregando} className="btn btn-primary shrink-0">Agregar</button>
      </form>
    </section>
  )
}
