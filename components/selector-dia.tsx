'use client'

import { useRouter } from 'next/navigation'
import { CalendarCheck2 } from 'lucide-react'
import { FechaInput } from '@/components/inputs'
import { iniciarCarga } from '@/lib/carga'

/** La fecha del inicio ("sábado 19 de diciembre"): al tocarla se abre el calendario para ir a cualquier día. Conserva la búsqueda y los filtros de la URL. */
export default function SelectorDia({ dia, texto }: { dia: string; texto: string }) {
  const router = useRouter()
  return (
    <FechaInput
      value={dia}
      onChange={(v) => {
        if (!v || v === dia) return
        const p = new URLSearchParams(window.location.search)
        p.set('fecha', v)
        iniciarCarga()
        router.push('/?' + p.toString())
      }}
      etiqueta={<><CalendarCheck2 size={15} className="text-rs-lime" />{texto}</>}
      claseBoton="inline-flex h-9 items-center gap-2 rounded-rs border border-rs-control px-4 text-sm font-semibold transition hover:border-rs-lime/50 hover:bg-rs-raised"
    />
  )
}
