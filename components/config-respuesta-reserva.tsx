'use client'

import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { guardarRespuestaReserva } from '@/app/(panel)/respuesta-reserva-actions'
import { EstadoGuardado, useAutoGuardar } from '@/components/estado-guardado'
import { MAX_MENSAJE, MAX_REGLAS, MENSAJE_AUTOMATICO, falloReglas, reglaVigente, versionesDe, type ReglaReserva } from '@/lib/respuesta-reserva'

const DIAS: [number, string][] = [[1, 'Lun'], [2, 'Mar'], [3, 'Mié'], [4, 'Jue'], [5, 'Vie'], [6, 'Sáb'], [0, 'Dom']]

/**
 * Qué contesta el bot de WhatsApp cuando el cliente elige «reservar para hoy», según el día y la hora en que escribe.
 * Manda la primera regla que coincide; si ninguna coincide, el bot manda el mensaje automático con el link. Se guarda solo.
 */
export default function ConfigRespuestaReserva({ inicial, hoy, ahora }: { inicial: ReglaReserva[]; /** Fecha y hora actuales del negocio, para el «probar». */ hoy: string; ahora: string }) {
  const [reglas, setReglas] = useState<ReglaReserva[]>(inicial)
  const [prueba, setPrueba] = useState<{ fecha: string; hora: string; turno: 'lleno' | 'con_lugar' }>({ fecha: hoy, hora: ahora, turno: 'con_lugar' })
  const cambiar = (i: number, c: Partial<ReglaReserva>) => setReglas((rs) => rs.map((r, k) => (k === i ? { ...r, ...c } : r)))
  const mover = (i: number, d: -1 | 1) => setReglas((rs) => { const k = i + d; if (k < 0 || k >= rs.length) return rs; const c = [...rs]; [c[i], c[k]] = [c[k], c[i]]; return c })
  const agregar = () => setReglas((rs) => [...rs, { id: crypto.randomUUID(), nombre: '', activa: true, dias: [], desde: '', hasta: '', fecha_desde: '', fecha_hasta: '', accion: 'link', lugar: 'cualquiera', turno_hora: '', mensaje: '' }])
  const alternarDia = (i: number, d: number) => setReglas((rs) => rs.map((r, k) => (k !== i ? r : { ...r, dias: r.dias.includes(d) ? r.dias.filter((x) => x !== d) : [...r.dias, d] })))
  const aviso = falloReglas(reglas)
  const { estado, error } = useAutoGuardar(JSON.stringify(reglas), () => guardarRespuestaReserva(reglas), { activo: !aviso })
  const elegida = reglaVigente(reglas, prueba.fecha, prueba.hora, prueba.turno === 'lleno')

  return (
    <div className="space-y-3" data-config-respuesta-reserva>
      <p className="text-xs text-rs-muted">
        El bot pregunta si la reserva es para hoy o para otro día. <b className="text-rs-text">Para otro día</b> manda siempre el mensaje automático. <b className="text-rs-text">Para hoy</b> también, salvo que una regla diga otra cosa.
      </p>
      <div className="rounded-md border border-rs-border/60 p-3">
        <p className="text-xs font-semibold">Mensaje automático (lo que sale por defecto)</p>
        <p className="mt-1 whitespace-pre-wrap text-xs text-rs-muted">{MENSAJE_AUTOMATICO}</p>
      </div>
      <p className="text-xs text-rs-muted">
        Las reglas se miran de arriba hacia abajo y vale <b className="text-rs-text">la primera que coincide</b> con el día y la hora en que el cliente escribe.
        En un mensaje propio podés escribir <code>{'{link}'}</code> donde quieras que aparezca el link.
      </p>
      {reglas.map((r, i) => (
        <div key={r.id} className={'space-y-2 rounded-md border border-rs-border/60 bg-rs-card/60 p-3 ' + (r.activa ? '' : 'opacity-60')} data-regla={i}>
          <div><label className="label" htmlFor={`rn_${r.id}`}>Nombre (solo para vos)</label><input id={`rn_${r.id}`} value={r.nombre} onChange={(e) => cambiar(i, { nombre: e.target.value })} maxLength={60} placeholder="Ej. Viernes a la noche" className="input w-full" /></div>
          <fieldset>
            <legend className="label">Días</legend>
            <div className="flex flex-wrap items-center gap-1.5">
              {DIAS.map(([d, t]) => <button key={d} type="button" onClick={() => alternarDia(i, d)} aria-pressed={r.dias.includes(d)} className={'btn btn-sm ' + (r.dias.includes(d) ? 'btn-primary' : '')}>{t}</button>)}
              <span className="text-xs text-rs-muted">{r.dias.length === 0 ? 'Sin marcar ninguno: todos los días.' : ''}</span>
            </div>
          </fieldset>
          <div className="grid gap-2 sm:grid-cols-4">
            <div><label className="label" htmlFor={`rd_${r.id}`}>Desde la hora</label><input id={`rd_${r.id}`} type="time" value={r.desde} onChange={(e) => cambiar(i, { desde: e.target.value })} className="input w-full" /></div>
            <div><label className="label" htmlFor={`rh_${r.id}`}>Hasta la hora</label><input id={`rh_${r.id}`} type="time" value={r.hasta} onChange={(e) => cambiar(i, { hasta: e.target.value })} className="input w-full" /></div>
            <div><label className="label" htmlFor={`rfd_${r.id}`}>Desde el día (opcional)</label><input id={`rfd_${r.id}`} type="date" value={r.fecha_desde} onChange={(e) => cambiar(i, { fecha_desde: e.target.value })} className="input w-full" /></div>
            <div><label className="label" htmlFor={`rfh_${r.id}`}>Hasta el día (opcional)</label><input id={`rfh_${r.id}`} type="date" value={r.fecha_hasta} onChange={(e) => cambiar(i, { fecha_hasta: e.target.value })} className="input w-full" /></div>
          </div>
          <p className="text-xs text-rs-muted">Sin horas: todo el día. Si «hasta» es más temprano que «desde» (20:00 a 02:00), sigue hasta la madrugada del día siguiente.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor={`rl_${r.id}`}>Según el lugar que quede hoy</label>
              <select id={`rl_${r.id}`} value={r.lugar} onChange={(e) => cambiar(i, { lugar: e.target.value as ReglaReserva['lugar'] })} className="input w-full">
                <option value="cualquiera">No mirar el lugar</option>
                <option value="lleno">Solo si el turno está lleno</option>
                <option value="con_lugar">Solo si el turno tiene lugar</option>
              </select>
            </div>
            {r.lugar !== 'cualquiera' && (
              <div><label className="label" htmlFor={`rt_${r.id}`}>Horario del turno a mirar</label><input id={`rt_${r.id}`} type="time" value={r.turno_hora} onChange={(e) => cambiar(i, { turno_hora: e.target.value })} className="input w-full" /><p className="mt-1 text-xs text-rs-muted">Ej. 12:00 para el almuerzo o 21:00 para la cena. «Lleno» es lo mismo que marca «Completo» en el sitio de reservas.</p></div>
            )}
          </div>
          <div>
            <label className="label" htmlFor={`ra_${r.id}`}>Qué responde</label>
            <select id={`ra_${r.id}`} value={r.accion} onChange={(e) => cambiar(i, { accion: e.target.value as ReglaReserva['accion'] })} className="input w-full sm:w-72">
              <option value="link">El mensaje automático (con el link)</option>
              <option value="mensaje">Un mensaje personalizado</option>
            </select>
          </div>
          {r.accion === 'mensaje' && (
            <div>
              <label className="label" htmlFor={`rm_${r.id}`}>Mensaje</label>
              <textarea id={`rm_${r.id}`} value={r.mensaje} onChange={(e) => cambiar(i, { mensaje: e.target.value })} maxLength={MAX_MENSAJE} rows={6} placeholder="Ej. Para reservas de hoy escribinos directamente por acá y te confirmamos." className="input w-full" />
              <p className="mt-1 text-xs text-rs-muted">Podés escribir varias versiones con el mismo sentido, separadas por una línea que diga <code>---</code>: el bot las alterna para no repetir siempre las mismas palabras.</p>
              {!r.mensaje.trim() && <p className="mt-1 text-xs text-rs-muted">Esta regla no se usa hasta que escribas el mensaje.</p>}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={r.activa} onChange={(e) => cambiar(i, { activa: e.target.checked })} className="h-4 w-4 accent-[#c8e62b]" />Activa</label>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} aria-label="Subir la regla" className="btn btn-sm"><ArrowUp size={13} /></button>
              <button type="button" onClick={() => mover(i, 1)} disabled={i === reglas.length - 1} aria-label="Bajar la regla" className="btn btn-sm"><ArrowDown size={13} /></button>
              <button type="button" onClick={() => setReglas((rs) => rs.filter((_, k) => k !== i))} aria-label={`Quitar ${r.nombre || 'la regla'}`} className="btn btn-sm btn-danger"><Trash2 size={13} /> Quitar</button>
            </div>
          </div>
        </div>
      ))}
      {reglas.length < MAX_REGLAS && <button type="button" onClick={agregar} className="btn btn-sm"><Plus size={14} /> Agregar regla</button>}

      <div className="rounded-md border border-rs-border/60 p-3">
        <p className="text-sm font-semibold">Probar una reserva para hoy</p>
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <div><label className="label" htmlFor="rr_pf">Si escriben el día</label><input id="rr_pf" type="date" value={prueba.fecha} onChange={(e) => setPrueba((p) => ({ ...p, fecha: e.target.value }))} className="input" /></div>
          <div><label className="label" htmlFor="rr_ph">a las</label><input id="rr_ph" type="time" value={prueba.hora} onChange={(e) => setPrueba((p) => ({ ...p, hora: e.target.value }))} className="input" /></div>
          {reglas.some((r) => r.lugar !== 'cualquiera') && <div><label className="label" htmlFor="rr_pl">y el turno está</label><select id="rr_pl" value={prueba.turno} onChange={(e) => setPrueba((p) => ({ ...p, turno: e.target.value as 'lleno' | 'con_lugar' }))} className="input"><option value="con_lugar">Con lugar</option><option value="lleno">Lleno</option></select></div>}
        </div>
        <p className="mt-2 text-sm" data-prueba-resultado>
          {elegida && elegida.accion === 'mensaje'
            ? <>Responde el mensaje de <b>{elegida.nombre || `la regla ${reglas.findIndex((r) => r.id === elegida.id) + 1}`}</b>:{versionesDe(elegida.mensaje).map((v, k) => <span key={k} className="mt-1 block whitespace-pre-wrap rounded-md bg-rs-card p-2 text-xs">{v}</span>)}</>
            : <>Manda <b>el mensaje automático</b>{elegida ? ` (por la regla ${elegida.nombre || reglas.findIndex((r) => r.id === elegida.id) + 1})` : ''}.</>}
        </p>
      </div>
      {aviso && <p className="text-xs text-rs-danger">{aviso}</p>}
      <EstadoGuardado estado={estado} error={error} />
    </div>
  )
}
