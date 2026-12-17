'use client'

import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { guardarMenusGrupo, type MenuGrupoEntrada } from '@/app/(panel)/promos-actions'
import { EstadoGuardado, useAutoGuardar } from '@/components/estado-guardado'

/**
 * Menús para grupos: desde cuántas personas el sitio de reservas los muestra, desde cuántas obliga a elegir uno (vacío = nunca) y la lista de menús (valen para todos los tipos de reserva).
 * Cuando es opcional se puede mostrar una recomendación y la opción «pedir de la carta para compartir».
 * Cada menú puede ofrecerse solo en ciertos turnos y hay una aclaración general que el cliente ve arriba de los menús.
 * La elección queda anotada al principio de las observaciones de la reserva. Con la cantidad vacía o sin menús que se ofrezcan, no se pide nada. Se guarda solo.
 */
export default function ConfigMenusGrupo({ desdeInicial, obligatorioInicial, recomendacionInicial, cartaInicial, notaInicial, inicial, turnos }: { desdeInicial: number | null; obligatorioInicial: number | null; recomendacionInicial: string; cartaInicial: boolean; notaInicial: string; inicial: MenuGrupoEntrada[]; /** Nombres de los turnos del sitio, para elegir en cuáles se ofrece cada menú. */ turnos: string[] }) {
  const [desde, setDesde] = useState(desdeInicial ? String(desdeInicial) : '')
  const [nota, setNota] = useState(notaInicial)
  const [obligatorio, setObligatorio] = useState(obligatorioInicial ? String(obligatorioInicial) : '')
  const [recomendacion, setRecomendacion] = useState(recomendacionInicial)
  const [carta, setCarta] = useState(cartaInicial)
  const [menus, setMenus] = useState<MenuGrupoEntrada[]>(inicial)
  const cambiar = (i: number, c: Partial<MenuGrupoEntrada>) => setMenus((ms) => ms.map((m, k) => (k === i ? { ...m, ...c } : m)))
  const mover = (i: number, d: -1 | 1) => setMenus((ms) => { const k = i + d; if (k < 0 || k >= ms.length) return ms; const c = [...ms]; [c[i], c[k]] = [c[k], c[i]]; return c })
  const agregar = () => setMenus((ms) => [...ms, { id: crypto.randomUUID(), nombre: '', descripcion: '', precio: '', modo_precio: 'persona', activa: true, turnos: [] }])
  const mismo = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
  const alternarTurno = (i: number, t: string) => setMenus((ms) => ms.map((m, k) => (k !== i ? m : { ...m, turnos: m.turnos.some((x) => mismo(x, t)) ? m.turnos.filter((x) => !mismo(x, t)) : [...m.turnos, t] })))
  // un menú cuyo nombre todavía está vacío no se manda (así el guardado automático no marca error mientras se lo completa)
  const { estado, error } = useAutoGuardar(JSON.stringify({ desde, obligatorio, recomendacion, carta, nota, menus }), () => guardarMenusGrupo({ desde, obligatorio, recomendacion, carta, nota, menus: menus.filter((m) => m.nombre.trim() !== '') }))
  const activos = menus.filter((m) => m.activa && m.nombre.trim()).length
  const n = Number(desde)
  const encendido = desde.trim() !== '' && n >= 2 && activos > 0
  const nOblig = obligatorio.trim() === '' ? null : Math.max(Number(obligatorio), n)   // no puede ser obligatorio antes de mostrarse
  const personas = (x: number) => `${x} persona${x === 1 ? '' : 's'}`

  return (
    <div className="mt-5 space-y-3 border-t border-rs-border pt-4" data-config-menus-grupo>
      <div>
        <h3 className="text-sm font-semibold">Menús para grupos</h3>
        <p className="mt-0.5 text-xs text-rs-muted">Desde cierta cantidad de personas, el sitio <b className="text-rs-text">muestra los menús</b> al reservar, y podés hacer que sea <b className="text-rs-text">obligatorio</b> elegir uno. Lo que elija el cliente queda anotado al principio de las observaciones de la reserva. Los menús valen para todos los tipos de reserva. Con la cantidad vacía o sin menús activos no se muestra nada.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor="mg_desde">Mostrar menús desde (personas)</label>
          <input id="mg_desde" value={desde} onChange={(e) => setDesde(e.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" placeholder="Vacío = apagado" className="input w-44" />
        </div>
        <div>
          <label className="label" htmlFor="mg_oblig">Obligatorio desde (personas)</label>
          <input id="mg_oblig" value={obligatorio} onChange={(e) => setObligatorio(e.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" placeholder="Vacío = nunca" className="input w-44" />
        </div>
        <p className={'pb-2 text-xs ' + (encendido ? 'font-semibold text-rs-ok' : 'text-rs-muted')}>
          {encendido
            ? `Activo: desde ${personas(n)} se muestran ${activos} menú${activos === 1 ? '' : 's'}; ${nOblig === null ? 'elegir es opcional.' : nOblig === n ? 'elegir es obligatorio.' : `es opcional hasta ${nOblig - 1} y obligatorio desde ${personas(nOblig)}.`}`
            : desde.trim() !== '' && n < 2 ? 'La cantidad tiene que ser 2 o más.' : desde.trim() !== '' && activos === 0 ? 'Todavía no se muestran: falta al menos un menú activo.' : 'Apagado: no se muestran menús a ningún grupo.'}
        </p>
      </div>
      <div>
        <label className="label" htmlFor="mg_reco">Recomendación cuando es opcional</label>
        <textarea id="mg_reco" value={recomendacion} onChange={(e) => setRecomendacion(e.target.value)} maxLength={300} rows={2} placeholder="Ej. Por ser un grupo grande, te recomendamos elegir un menú o pedir productos de la carta para compartir." className="input w-full" />
        <label className="mt-2 flex items-center gap-1.5 text-sm"><input type="checkbox" checked={carta} onChange={(e) => setCarta(e.target.checked)} className="h-4 w-4 accent-[#c8e62b]" />Ofrecer también «Vamos a pedir de la carta para compartir»</label>
      </div>
      <div>
        <label className="label" htmlFor="mg_nota">Aclaración general (opcional)</label>
        <textarea id="mg_nota" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={500} rows={2} placeholder="Ej. Los menús no incluyen bebidas." className="input w-full" />
        <p className="mt-1 text-xs text-rs-muted">El cliente la ve arriba de los menús.</p>
      </div>
      {menus.map((m, i) => (
        <div key={m.id} className="space-y-2 rounded-md border border-rs-border/60 bg-rs-card/60 p-3" data-menu-grupo={i}>
          <div className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr]">
            <div><label className="label" htmlFor={`mgn_${m.id}`}>Nombre del menú</label><input id={`mgn_${m.id}`} value={m.nombre} onChange={(e) => cambiar(i, { nombre: e.target.value })} maxLength={60} placeholder="Ej. Menú Parrilla" className="input w-full" /></div>
            <div><label className="label" htmlFor={`mgp_${m.id}`}>Precio ($)</label><input id={`mgp_${m.id}`} value={m.precio} onChange={(e) => cambiar(i, { precio: e.target.value })} inputMode="decimal" placeholder="Sin precio" className="input w-full" /></div>
            <div><label className="label" htmlFor={`mgm_${m.id}`}>El precio es</label>
              <select id={`mgm_${m.id}`} value={m.modo_precio} onChange={(e) => cambiar(i, { modo_precio: e.target.value as MenuGrupoEntrada['modo_precio'] })} className="input w-full"><option value="persona">Por persona</option><option value="reserva">Por reserva</option></select></div>
          </div>
          <div><label className="label" htmlFor={`mgd_${m.id}`}>Qué incluye</label><textarea id={`mgd_${m.id}`} value={m.descripcion} onChange={(e) => cambiar(i, { descripcion: e.target.value })} maxLength={400} rows={2} placeholder="Ej. Entrada, parrilla para compartir, postre y bebida." className="input w-full" /></div>
          {turnos.length > 0 && (
            <fieldset>
              <legend className="label">Turnos en los que se ofrece</legend>
              <div className="flex flex-wrap items-center gap-2">
                {turnos.map((t) => { const on = m.turnos.some((x) => mismo(x, t)); return <button key={t} type="button" onClick={() => alternarTurno(i, t)} aria-pressed={on} className={'btn btn-sm ' + (on ? 'btn-primary' : '')}>{t}</button> })}
                <span className="text-xs text-rs-muted">{m.turnos.length === 0 ? 'Sin marcar ninguno: se ofrece en todos.' : 'Solo en los marcados.'}</span>
              </div>
            </fieldset>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={m.activa} onChange={(e) => cambiar(i, { activa: e.target.checked })} className="h-4 w-4 accent-[#c8e62b]" />Se ofrece</label>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} aria-label="Subir el menú" className="btn btn-sm"><ArrowUp size={13} /></button>
              <button type="button" onClick={() => mover(i, 1)} disabled={i === menus.length - 1} aria-label="Bajar el menú" className="btn btn-sm"><ArrowDown size={13} /></button>
              <button type="button" onClick={() => setMenus((ms) => ms.filter((_, k) => k !== i))} aria-label={`Quitar ${m.nombre || 'el menú'}`} className="btn btn-sm btn-danger"><Trash2 size={13} /> Quitar</button>
            </div>
          </div>
        </div>
      ))}
      {menus.length < 12 && <button type="button" onClick={agregar} className="btn btn-sm"><Plus size={14} /> Agregar menú</button>}
      <EstadoGuardado estado={estado} error={error} />
    </div>
  )
}
