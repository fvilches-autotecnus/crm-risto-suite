'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

/**
 * Diálogo modal. Se dibuja en <body> (portal) para que ninguna tabla, tarjeta ni contenedor con
 * overflow/transform lo recorte, y se centra con scroll propio cuando es más alto que la pantalla.
 */
export default function Modal({ titulo, onClose, children, ancho = 'max-w-lg', cierraConFondo = true, scrollInterno = false }: { titulo: string; onClose: () => void; children: React.ReactNode; ancho?: string; /** false: un clic fuera del diálogo no lo cierra (formularios donde se pierde lo escrito). */ cierraConFondo?: boolean; /** true: el diálogo nunca pasa de la altura de la pantalla; el título queda fijo y el contenido se desplaza adentro (se puede dejar un pie fijo con `sticky bottom-0`). */ scrollInterno?: boolean }) {
  const caja = useRef<HTMLDivElement>(null)
  // se cierra con un clic en el fondo solo si el botón se apretó Y se soltó sobre el fondo, y no sobre su barra de desplazamiento (arrastrar la barra cerraba el diálogo sin querer)
  const abajoEnFondo = useRef(false)
  const fondoAbajo = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const enBarra = e.clientX >= r.left + e.currentTarget.clientWidth || e.clientY >= r.top + e.currentTarget.clientHeight
    abajoEnFondo.current = e.target === e.currentTarget && !enBarra
  }
  const fondoArriba = (e: React.MouseEvent<HTMLDivElement>) => {
    if (cierraConFondo && abajoEnFondo.current && e.target === e.currentTarget) onClose()
    abajoEnFondo.current = false
  }
  const [montado, setMontado] = useState(false)
  useEffect(() => setMontado(true), [])

  useEffect(() => {
    if (!montado) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    // evita que la página de fondo se desplace mientras el diálogo está abierto
    const previo = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // foco en el primer campo (o en el diálogo) para poder escribir/usar teclado enseguida
    const t = setTimeout(() => {
      // solo si el foco todavía no está dentro del diálogo (no le pisamos un campo que la persona ya eligió)
      if (caja.current && document.activeElement !== caja.current && caja.current.contains(document.activeElement)) return
      ;(caja.current?.querySelector<HTMLElement>('input:not([type=hidden]):not([disabled]), select, textarea') ?? caja.current)?.focus()
    }, 30)
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = previo; clearTimeout(t) }
  }, [onClose, montado])

  if (!montado) return null
  return createPortal(
    <div className={'fixed inset-0 z-50 animate-fade-in bg-black/70 backdrop-blur-sm ' + (scrollInterno ? '' : 'overflow-y-auto')} onMouseDown={fondoAbajo} onMouseUp={fondoArriba}>
      {/* min-h-full + items-center: se centra si entra, y si es más alto que la pantalla se puede desplazar completo (sin cortar el borde superior) */}
      <div className={'flex items-start justify-center sm:items-center ' + (scrollInterno ? 'h-full p-2 sm:p-4' : 'min-h-full p-4')} onMouseDown={fondoAbajo} onMouseUp={fondoArriba}>
        <div ref={caja} tabIndex={-1} role="dialog" aria-modal="true" aria-label={titulo} className={'card w-full animate-scale-in border-rs-control shadow-2xl shadow-black/60 outline-none ' + (scrollInterno ? 'flex max-h-full flex-col p-4 sm:p-5 ' : 'my-4 p-5 ') + ancho}>
          <div className={'flex shrink-0 items-center justify-between ' + (scrollInterno ? 'mb-3' : 'mb-4')}>
            <h2 className="text-base font-bold">{titulo}</h2>
            <button onClick={onClose} aria-label="Cerrar" className="rounded-md p-1 text-rs-muted transition hover:rotate-90 hover:bg-rs-raised hover:text-rs-text"><X size={18} /></button>
          </div>
          {scrollInterno ? <div className="-mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1">{children}</div> : children}
        </div>
      </div>
    </div>,
    document.body,
  )
}
