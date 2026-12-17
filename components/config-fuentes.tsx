'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Copy, ExternalLink, Plus, Trash2 } from 'lucide-react'
import { agregarFuente, quitarFuente } from '@/app/(panel)/fuentes-actions'
import { useToast } from '@/components/feedback'
import { ORIGEN_RESERVAS, origenPublico } from '@/lib/origen-reservas'

export interface FuenteGuardada { id: string; nombre: string; codigo: string }

const SUGERIDAS = ['Instagram', 'Facebook', 'Google', 'Sitio web', 'TikTok', 'WhatsApp']

/**
 * Enlaces por origen: un enlace de reservas por cada lugar donde el negocio lo publica. La reserva que entra por uno queda marcada
 * y Métricas muestra de dónde vienen (solo si hay al menos un enlace guardado).
 */
export default function ConfigFuentes({ slug, fuentes }: { slug: string; fuentes: FuenteGuardada[] }) {
  const [nombre, setNombre] = useState('')
  const [origen, setOrigen] = useState('')
  const [ocupado, iniciar] = useTransition()
  const toast = useToast()
  const router = useRouter()
  useEffect(() => setOrigen(window.location.origin), [])
  const url = (codigo: string) => (ORIGEN_RESERVAS ? `${ORIGEN_RESERVAS}/${slug}?c=${codigo}` : `${origenPublico(origen)}/reservar/${slug}?c=${codigo}`)
  const copiar = async (t: string) => { try { await navigator.clipboard.writeText(t); toast({ texto: 'Enlace copiado' }) } catch { toast({ tipo: 'error', texto: t }) } }
  const hacer = (accion: () => Promise<{ ok: boolean; error?: string }>, listo: () => void) => iniciar(async () => {
    const r = await accion()
    if (!r.ok) { toast({ tipo: 'error', texto: r.error ?? 'No se pudo guardar' }); return }
    listo(); router.refresh()
  })
  const agregar = (n: string) => hacer(() => agregarFuente(n), () => { setNombre(''); toast({ texto: 'Enlace creado' }) })
  const libres = SUGERIDAS.filter((s) => !fuentes.some((f) => f.nombre.toLowerCase() === s.toLowerCase()))

  return (
    <div className="mt-3 space-y-3" data-config-fuentes>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (nombre.trim()) agregar(nombre) }}>
        <div className="min-w-0 flex-1">
          <label className="label" htmlFor="fu_nombre">Nombre de la fuente</label>
          <input id="fu_nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={40} placeholder="Ej. Instagram, Sitio web institucional, Folleto" className="input w-full" />
        </div>
        <button type="submit" disabled={ocupado || !nombre.trim()} className="btn btn-primary"><Plus size={14} />Crear enlace</button>
      </form>
      {libres.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-rs-muted">
          Agregar rápido:
          {libres.map((s) => <button key={s} type="button" disabled={ocupado} onClick={() => agregar(s)} className="btn btn-sm">{s}</button>)}
        </div>
      )}
      {fuentes.length === 0 ? (
        <p className="text-sm text-rs-muted">Todavía no hay enlaces. Cuando crees el primero, en Métricas aparece “De dónde vienen las reservas”.</p>
      ) : (
        <ul className="space-y-2">
          {fuentes.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-2 rounded-md bg-rs-raised/50 px-3 py-2 text-sm" data-fuente={f.codigo}>
              <span className="w-full shrink-0 truncate font-semibold sm:w-40">{f.nombre}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-xs" title={url(f.codigo)}>{url(f.codigo)}</span>
              <button type="button" onClick={() => copiar(url(f.codigo))} className="btn btn-sm"><Copy size={13} />Copiar</button>
              <a href={url(f.codigo)} target="_blank" rel="noopener noreferrer" className="btn btn-sm"><ExternalLink size={13} />Abrir</a>
              <button type="button" disabled={ocupado} onClick={() => hacer(() => quitarFuente(f.id), () => toast({ texto: 'Enlace quitado de la lista' }))} aria-label={`Quitar ${f.nombre}`} className="btn btn-sm btn-danger"><Trash2 size={13} /></button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-rs-muted">Publicá cada enlace en su lugar (la biografía de Instagram, el botón de tu web, etc.). Solo se identifican las reservas hechas desde el sitio de reservas. Quitar un enlace de la lista no lo rompe.</p>
    </div>
  )
}
