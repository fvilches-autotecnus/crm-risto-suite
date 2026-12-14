'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { MessageCircle, Plus } from 'lucide-react'
import { agregarEspera, avisarEspera, cambiarEspera, guardarConfigEspera, type Resultado } from '@/app/(panel)/lista-espera-actions'
import { fechaLarga } from '@/lib/fechas'
import { ESTADOS_ESPERA, linkEspera, mensajeEspera, type ConfigEspera, type EntradaEspera } from '@/lib/lista-espera'
import TelefonoWA from '@/components/telefono-wa'

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

interface Props {
  entradas: EntradaEspera[]; conLugar: string[]; config: ConfigEspera; hoy: string; ahora: string; zona: string; ubicaciones: string[]
  negocio: string; slug: string; puedeEscribir: boolean; puedeAdministrar: boolean; whatsappLocal: string
}

export default function ListaEsperaAdmin({ entradas, conLugar, config, hoy, ahora, zona, ubicaciones, negocio, slug, puedeEscribir, puedeAdministrar, whatsappLocal }: Props) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [pendiente, start] = useTransition()
  const [origen, setOrigen] = useState('')
  useEffect(() => { setOrigen(window.location.origin) }, [])
  // se refresca sola: los lugares se liberan y los links vencen mientras la pantalla está abierta
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh() }, 60000); return () => clearInterval(t) }, [router])

  const hacer = (f: () => Promise<Resultado>) => start(async () => { setError(''); const r = await f(); if (!r.ok) setError(r.error); router.refresh() })

  const venceLocal = (iso: string) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zona }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`
  }
  const urlWA = (e: EntradaEspera, vence: string, token: string) => `https://wa.me/${e.telefono.replace(/\D/g, '')}?text=${encodeURIComponent(mensajeEspera({ nombre: e.nombre, local: negocio, fecha: e.fecha, hora: e.hora, personas: e.personas, vence, hoy, link: linkEspera(origen, slug, token) }))}`

  const avisar = (e: EntradaEspera) => {
    // la pestaña se abre en el mismo toque (si no, el navegador la bloquea) y se completa cuando el lugar quedó retenido
    const ventana = window.open('about:blank', '_blank')
    start(async () => {
      setError('')
      const r = await avisarEspera(e.id)
      if (!r.ok) { ventana?.close(); setError(r.error) }
      else if (ventana) ventana.location.href = urlWA(e, r.vence, r.token)
      router.refresh()
    })
  }

  const dow = new Date(hoy + 'T12:00:00Z').getUTCDay()
  const buenMomento = (config.ventanas[String(dow)] ?? []).some(([d, h]) => ahora >= d && ahora < h)
  const fechas = [...new Set(entradas.map((e) => e.fecha))]
  const activas = entradas.filter((e) => e.estado === 'esperando' || e.estado === 'avisada')
  const boton = 'btn btn-sm'

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Lista de espera</h1>
        <p className="text-sm text-rs-muted">Quienes quisieron reservar en un horario completo. Anotarse no ocupa lugar: se retiene recién cuando les avisás, mientras dura su link.</p>
      </div>
      <div className="card flex flex-wrap items-center gap-x-4 gap-y-1 p-3 text-sm">
        <span><b>{activas.length}</b> en espera</span>
        <span className="text-rs-warn"><b>{activas.filter((e) => e.estado === 'avisada').reduce((s, e) => s + e.personas, 0)}</b> lugares retenidos</span>
        <span className="text-rs-ok"><b>{conLugar.length}</b> {conLugar.length === 1 ? 'ya puede entrar' : 'ya pueden entrar'}</span>
        <span className="text-rs-muted">{buenMomento ? 'Ahora es un buen momento para avisar (franja de poca entrada de reservas).' : 'Ahora estás fuera de las franjas recomendadas para avisar.'}</span>
      </div>
      {error && <p role="alert" className="rounded-md border border-rs-danger/40 bg-rs-danger/10 px-3 py-2 text-sm text-rs-danger">{error}</p>}

      {entradas.length === 0 && <p className="card p-4 text-sm text-rs-muted">Todavía no hay nadie en la lista. Cuando un horario esté completo, el sitio de reservas ofrece anotarse.</p>}
      {fechas.map((f) => {
        const delDia = entradas.filter((e) => e.fecha === f)
        const orden = delDia.filter((e) => e.estado === 'esperando' || e.estado === 'avisada').map((e) => e.id)
        return (
          <section key={f} className="card space-y-2 p-3">
            <h2 className="font-bold">{fechaLarga(f)}</h2>
            {delDia.map((e) => {
              const activa = e.estado === 'esperando' || e.estado === 'avisada'
              const hay = conLugar.includes(e.id)
              return (
                <div key={e.id} className={'rounded-rs-lg border p-2.5 text-sm ' + (hay ? 'border-rs-ok/60' : 'border-rs-control') + (activa ? '' : ' opacity-60')} data-espera={e.nombre}>
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <p className="font-semibold">{activa ? `${orden.indexOf(e.id) + 1}. ` : ''}{e.nombre} · {e.personas} pers. · {e.hora}</p>
                    <span className="flex gap-1.5">
                      {hay && <span className="badge bg-rs-ok/20 text-rs-ok">Hay lugar</span>}
                      <span className={'badge ' + ESTADOS_ESPERA[e.estado].clase}>{ESTADOS_ESPERA[e.estado].texto}</span>
                    </span>
                  </div>
                  <p className="text-xs text-rs-muted">
                    {e.ubicacion ?? 'Cualquier ubicación'} · <TelefonoWA tel={e.telefono} texto={`+${e.telefono}`} />
                    {e.estado === 'avisada' && e.vence_en ? ` · retenido${e.ubicacion_ofrecida ? ` en ${e.ubicacion_ofrecida}` : ''} hasta ${venceLocal(e.vence_en).slice(11)} h` : ''}
                    {e.nota ? ` · ${e.nota}` : ''}
                  </p>
                  {e.observaciones && <p className="mt-0.5 text-xs"><span className="text-rs-muted">Observaciones:</span> {e.observaciones}</p>}
                  {puedeEscribir && activa && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {e.estado === 'esperando' && <button type="button" className={boton + (hay ? ' btn-primary' : '')} disabled={pendiente || !hay} title={hay ? undefined : 'Todavía no hay lugar para este grupo'} onClick={() => avisar(e)}><MessageCircle size={14} />Avisar por WhatsApp</button>}
                      {e.estado === 'avisada' && e.token && e.vence_en && origen && <a className={boton} target="_blank" rel="noopener noreferrer" href={urlWA(e, venceLocal(e.vence_en), e.token)}><MessageCircle size={14} />Volver a mandar</a>}
                      {e.estado === 'avisada' && <button type="button" className={boton} disabled={pendiente} onClick={() => hacer(() => cambiarEspera(e.id, 'confirmar'))}>Confirmar por la persona</button>}
                      {e.estado === 'avisada' && <button type="button" className={boton} disabled={pendiente} onClick={() => hacer(() => cambiarEspera(e.id, 'liberar'))}>Liberar lo retenido</button>}
                      <button type="button" className={boton} disabled={pendiente} onClick={() => hacer(() => cambiarEspera(e.id, 'quitar'))}>Quitar</button>
                    </div>
                  )}
                </div>
              )
            })}
          </section>
        )
      })}

      {puedeEscribir && <Agregar hoy={hoy} ubicaciones={ubicaciones} />}
      {puedeAdministrar && <Configuracion key={JSON.stringify(config)} config={config} whatsappLocal={whatsappLocal} />}
    </div>
  )
}

function Agregar({ hoy, ubicaciones }: { hoy: string; ubicaciones: string[] }) {
  const router = useRouter()
  const vacio = { fecha: hoy, hora: '21:00', personas: 2, ubicacion: '', nombre: '', telefono: '', observaciones: '' }
  const [d, setD] = useState(vacio)
  const [msg, setMsg] = useState('')
  const [pendiente, start] = useTransition()
  return (
    <details className="card p-3 text-sm">
      <summary className="flex cursor-pointer items-center gap-1.5 font-bold"><Plus size={15} />Anotar a alguien a mano</summary>
      <form className="mt-3 grid gap-2 sm:grid-cols-3" onSubmit={(ev) => { ev.preventDefault(); start(async () => { const r = await agregarEspera(d); setMsg(r.ok ? 'Anotado.' : r.error); if (r.ok) setD({ ...vacio, fecha: d.fecha }); router.refresh() }) }}>
        <div><label className="label" htmlFor="le_n">Nombre</label><input id="le_n" className="input w-full" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} required /></div>
        <div><label className="label" htmlFor="le_t">WhatsApp (con 549)</label><input id="le_t" className="input w-full" inputMode="tel" value={d.telefono} onChange={(e) => setD({ ...d, telefono: e.target.value })} required /></div>
        <div><label className="label" htmlFor="le_p">Personas</label><input id="le_p" type="number" min={1} max={200} className="input w-full" value={d.personas} onChange={(e) => setD({ ...d, personas: Number(e.target.value) })} required /></div>
        <div><label className="label" htmlFor="le_f">Día</label><input id="le_f" type="date" min={hoy} className="input w-full" value={d.fecha} onChange={(e) => setD({ ...d, fecha: e.target.value })} required /></div>
        <div><label className="label" htmlFor="le_h">Horario</label><input id="le_h" type="time" className="input w-full" value={d.hora} onChange={(e) => setD({ ...d, hora: e.target.value })} required /></div>
        <div><label className="label" htmlFor="le_u">Ubicación</label><select id="le_u" className="input w-full" value={d.ubicacion} onChange={(e) => setD({ ...d, ubicacion: e.target.value })}><option value="">Cualquiera</option>{ubicaciones.map((u) => <option key={u}>{u}</option>)}</select></div>
        <div className="sm:col-span-3"><label className="label" htmlFor="le_o">Observaciones (opcional)</label><input id="le_o" className="input w-full" maxLength={400} value={d.observaciones} onChange={(e) => setD({ ...d, observaciones: e.target.value })} /></div>
        <button className="btn btn-primary sm:col-span-3" disabled={pendiente}>Anotar</button>
        {msg && <p role="status" className="text-rs-muted sm:col-span-3">{msg}</p>}
      </form>
    </details>
  )
}

function Configuracion({ config, whatsappLocal }: { config: ConfigEspera; whatsappLocal: string }) {
  const router = useRouter()
  const [c, setC] = useState({ whatsapp: config.whatsapp ?? '', origen: config.origen, dia_desde: config.dia_desde, dia_hasta: config.dia_hasta, horas_urgente: config.horas_urgente, vencimiento_min: config.vencimiento_min, vencimiento_urgente_min: config.vencimiento_urgente_min,
    ventanas: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), (config.ventanas[String(d)] ?? []).map((f) => f.join('-')).join(', ')])) as Record<string, string> })
  const [msg, setMsg] = useState('')
  const [pendiente, start] = useTransition()
  const num = (etiqueta: string, k: 'horas_urgente' | 'vencimiento_min' | 'vencimiento_urgente_min') => <div><label className="label">{etiqueta}</label><input type="number" min={0} className="input w-full" value={c[k]} onChange={(e) => setC({ ...c, [k]: Number(e.target.value) })} /></div>
  const hora = (etiqueta: string, k: 'dia_desde' | 'dia_hasta') => <div><label className="label">{etiqueta}</label><input type="time" className="input w-full" value={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.value })} /></div>
  return (
    <details className="card p-3 text-sm">
      <summary className="cursor-pointer font-bold">Configuración</summary>
      <div className="mt-3 space-y-3">
        <p className="text-rs-muted">Por ahora los avisos se mandan a mano (botón “Avisar por WhatsApp”). El envío automático por la API oficial se activa cuando el local tenga su número y plantilla.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="le_cfg_wa">WhatsApp que recibe las inscripciones</label>
            <input id="le_cfg_wa" className="input w-full" inputMode="tel" placeholder={whatsappLocal || 'Ej. 5493415551234'} value={c.whatsapp} onChange={(e) => setC({ ...c, whatsapp: e.target.value })} />
            <p className="mt-1 text-xs text-rs-muted">Vacío = el del local. Ese número tiene que tener un bot que registre las solicitudes de reserva.</p>
          </div>
          <div>
            <label className="label" htmlFor="le_cfg_origen">Origen que queda en la reserva</label>
            <input id="le_cfg_origen" className="input w-full" maxLength={40} value={c.origen} onChange={(e) => setC({ ...c, origen: e.target.value })} />
            <p className="mt-1 text-xs text-rs-muted">Se ve como “Campaña” en la reserva. No viaja en el link. Si la persona había entrado por un enlace de difusión, queda ese.</p>
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {num('Vencimiento del link (minutos)', 'vencimiento_min')}{num('Si la reserva es cercana (minutos)', 'vencimiento_urgente_min')}{num('Es cercana si faltan hasta (horas)', 'horas_urgente')}
          {hora('El plazo corre desde', 'dia_desde')}{hora('Hasta', 'dia_hasta')}
        </div>
        <div>
          <p className="font-semibold">Franjas recomendadas para avisar (poca entrada de reservas)</p>
          <div className="mt-1 grid gap-2 sm:grid-cols-2">{DIAS.map((dia, i) => <div key={dia}><label className="label">{dia}</label><input className="input w-full" placeholder="sin avisos" value={c.ventanas[String(i)]} onChange={(e) => setC({ ...c, ventanas: { ...c.ventanas, [i]: e.target.value } })} /></div>)}</div>
        </div>
        <button type="button" className="btn btn-primary" disabled={pendiente} onClick={() => start(async () => { const r = await guardarConfigEspera(c); setMsg(r.ok ? 'Guardado.' : r.error); router.refresh() })}>Guardar</button>
        {msg && <span role="status" className="ml-2 text-rs-muted">{msg}</span>}
      </div>
    </details>
  )
}
