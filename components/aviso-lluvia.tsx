'use client'

import { useEffect, useState } from 'react'
import { consultarAvisoLluvia } from '@/app/reservar/[slug]/aviso-lluvia-actions'

/** Antes de confirmar: avisa si, para este grupo, la reserva quedaría sin prioridad bajo techo en caso de lluvia. Sin aviso no muestra nada. */
export default function AvisoLluvia({ slug, fecha, hora, personas, ubicacion, sede }: { slug: string; fecha: string; hora: string; personas: number; ubicacion: string; sede: string }) {
  const [aviso, setAviso] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    setAviso(null)
    if (hora) consultarAvisoLluvia(slug, fecha, hora, personas, ubicacion, sede).then((a) => { if (vivo) setAviso(a) }).catch(() => {})
    return () => { vivo = false }
  }, [slug, fecha, hora, personas, ubicacion, sede])
  if (!aviso) return null
  return <p role="status" data-aviso-lluvia className="whitespace-pre-line rounded-md border border-rs-warn/40 bg-rs-warn/10 p-3 text-sm">{aviso}</p>
}
