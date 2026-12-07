'use client'
import { useRef } from 'react'
import { useRouter } from 'next/navigation'

/** Las secciones de Configuración guardan con sus propias acciones y refrescan /configuracion; acá, dentro de la guía, se vuelve a pedir la pantalla un instante después de tocar un botón. */
export default function AutoRefrescar({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const t = useRef<ReturnType<typeof setTimeout> | null>(null)
  const programar = () => { if (t.current) clearTimeout(t.current); t.current = setTimeout(() => router.refresh(), 1600) }
  return <div onClickCapture={(e) => { if ((e.target as HTMLElement).closest('button, [type=submit]')) programar() }} onSubmitCapture={programar}>{children}</div>
}
