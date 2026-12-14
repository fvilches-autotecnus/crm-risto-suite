'use client'

import { MessageCircle } from 'lucide-react'
import { urlWhatsApp } from '@/lib/telefono'

/** Un teléfono que, al tocarlo, abre el chat de WhatsApp de ese número. */
export default function TelefonoWA({ tel, texto, vacio = '—', className = '' }: { tel: string | null | undefined; /** Cómo mostrarlo (por defecto, el número). */ texto?: string; vacio?: React.ReactNode; className?: string }) {
  if (!tel) return <>{vacio}</>
  const url = urlWhatsApp(tel)
  if (!url) return <>{texto ?? tel}</>
  return (
    // el clic no llega a la fila o tarjeta que lo contiene (que abre la ficha)
    <a href={url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} title={`Abrir WhatsApp de ${tel}`} className={'inline-flex items-center gap-1 whitespace-nowrap underline decoration-dotted underline-offset-2 hover:text-rs-lime ' + className}>
      <MessageCircle size={12} className="shrink-0" />{texto ?? tel}
    </a>
  )
}
