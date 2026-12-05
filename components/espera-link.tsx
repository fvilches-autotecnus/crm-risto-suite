'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { responderListaEspera } from '@/app/reservar/[slug]/espera-actions'

export default function BotonesEspera({ slug, token }: { slug: string; token: string }) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const hacer = async (accion: 'confirmar' | 'rechazar') => {
    if (enviando) return
    setEnviando(true); setError('')
    const r = await responderListaEspera(slug, token, accion).catch(() => ({ ok: false as const, error: 'No pudimos completar la operación. Revisá tu conexión.' }))
    if (!r.ok) setError(r.error)
    router.refresh()
    setEnviando(false)
  }
  return (
    <div className="space-y-2">
      {error && <p role="alert" className="text-sm text-rs-danger">{error}</p>}
      <button type="button" disabled={enviando} onClick={() => hacer('confirmar')} className="btn btn-primary h-12 w-full text-base">{enviando ? 'Un momento…' : 'Confirmar mi reserva'}</button>
      <button type="button" disabled={enviando} onClick={() => hacer('rechazar')} className="btn w-full">No voy a poder ir</button>
    </div>
  )
}
