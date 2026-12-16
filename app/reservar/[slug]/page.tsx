import { SLUG_DEMO } from '@/lib/demo'
import { CLAVES_CFG_SEDE, COLUMNAS_CFG_SITIO, cfgSitio } from '@/lib/cfg-sitio'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import ReservarPublico from '@/components/reservar-publico'
import { formatoHoraDe, hoyEn } from '@/lib/fechas'
import { traducir, varianteDe } from '@/lib/idioma'
import { resolverModulos } from '@/lib/modulos'
import { iconosMarca, origenCrm, urlAbsoluta, variablesMarca } from '@/lib/marca'
import { cargarMarcaSitio, resolverSitio } from '@/lib/sitio-reservas'
import { labelTipo } from '@/lib/reservas'
import { urlImagen } from '@/lib/carta'
import type { ShowWeb } from '@/lib/shows'
import { estiloFuente } from '@/lib/fuentes-marca'
import { createAdminClient } from '@/lib/supabase/server'
import type { MenuGrupoWeb, PromoWeb, SedeWeb, TipoWeb } from './actions'

const esComodin = (n: string) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().startsWith('cualquier')

// Sitio público de reservas (de prueba). Se regenera cada minuto y al guardar la configuración en el CRM.
export const revalidate = 60

/** Pestaña, ícono y miniatura al compartir el link: con la marca del local y la de Risto Suite (la miniatura la arma ./opengraph-image). */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const s = await cargarMarcaSitio((await params).slug)
  const base = origenCrm() || undefined
  const slug = (await params).slug
  if (!s) return { title: 'Reservá tu mesa', robots: { index: false, follow: false } }
  const tr = (t: string) => traducir(s.variante, t)
  const ico = iconosMarca(s.marca, slug) ?? { icon: `${origenCrm()}/logo.jpeg`, apple: `${origenCrm()}/logo.jpeg` }
  const desc = s.subtitulo || tr(`Reservá tu mesa en ${s.nombre}`)
  return {
    metadataBase: base ? new URL(base) : undefined,
    title: tr(`Reservá tu mesa · ${s.nombre}`), description: desc, robots: { index: false, follow: false },
    icons: ico,
    openGraph: { title: tr(`Reservá tu mesa · ${s.nombre}`), description: desc, siteName: 'Risto Suite', type: 'website', locale: 'es_AR' },
  }
}

export default async function ReservarPage({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug
  const sitio = await resolverSitio(slug)   // la dirección puede ser la de un negocio (todas sus sedes), la de una sede o la de un sitio que agrupa varias
  if (!sitio) notFound()
  const admin = createAdminClient()
  const negocio = sitio.negocio
  if (!resolverModulos(negocio.modulos).reservas) notFound()
  const slugNegocio = negocio.slug as string   // las consultas a la base siempre van con el slug del negocio
  const [{ data: cfg }, { data: ubs }, { data: cat }, { data: cal }, { data: cfgSedes }] = await Promise.all([
    admin.from('reservas_web_config').select(COLUMNAS_CFG_SITIO).eq('negocio_id', negocio.id).maybeSingle(),
    admin.from('ubicaciones').select('nombre, sucursal_id').eq('negocio_id', negocio.id).eq('activo', true).order('orden').order('nombre'),
    admin.from('reserva_tipos').select('clave, etiqueta, activo, orden, modo, dias_semana, fechas, desde, hasta, fechas_extra, fechas_excluidas, descripcion').eq('negocio_id', negocio.id).order('orden'),
    admin.rpc('web_calendario', { p: { negocio: slugNegocio } }),
    admin.from('config_sedes').select('sucursal_id, web, tipos').eq('negocio_id', negocio.id),
  ])
  // descripciones y promos de los tipos: solo en los negocios que tienen el módulo "Promos de reservas"
  const promosActivo = resolverModulos(negocio.modulos).promos
  const { data: opsDb } = promosActivo ? await admin.from('reserva_tipo_opciones').select('id, tipo_clave, nombre, descripcion, precio, modo_precio').eq('negocio_id', negocio.id).eq('activa', true).order('orden') : { data: [] as { id: string; tipo_clave: string; nombre: string; descripcion: string | null; precio: number | null; modo_precio: 'persona' | 'reserva' }[] }
  // precios especiales por fecha de esas promos (solo los vigentes o futuros)
  const { data: espDb } = promosActivo && (opsDb ?? []).length ? await admin.from('reserva_opcion_precios').select('opcion_id, fecha_desde, fecha_hasta, precio, precio_tachado, motivo').eq('negocio_id', negocio.id).gte('fecha_hasta', hoyEn(negocio.zona_horaria as string | undefined)).order('fecha_desde') : { data: [] as { opcion_id: string; fecha_desde: string; fecha_hasta: string; precio: number; precio_tachado: number | null; motivo: string | null }[] }
  const promosDe = (clave: string): PromoWeb[] => (opsDb ?? []).filter((o) => o.tipo_clave === clave).map((o) => ({ especiales: (espDb ?? []).filter((e) => e.opcion_id === o.id).map((e) => ({ desde: e.fecha_desde as string, hasta: e.fecha_hasta as string, precio: Number(e.precio), tachado: e.precio_tachado === null ? null : Number(e.precio_tachado), motivo: (e.motivo as string | null) ?? null })), id: o.id as string, nombre: o.nombre as string, descripcion: (o.descripcion as string | null) ?? null, precio: o.precio === null ? null : Number(o.precio), modo: o.modo_precio as 'persona' | 'reserva' }))
  if (!cfg?.activo) notFound()
  // menús de grupo: solo si el local fijó desde cuántas personas se piden
  const { data: menusDb } = Number(cfg.menu_grupo_desde) > 0 ? await admin.from('reserva_menus_grupo').select('id, nombre, descripcion, precio, modo_precio, turnos').eq('negocio_id', negocio.id).eq('activa', true).order('orden') : { data: [] as { id: string; nombre: string; descripcion: string | null; precio: number | null; modo_precio: 'persona' | 'reserva'; turnos: string[] | null }[] }
  const menus: MenuGrupoWeb[] = (menusDb ?? []).map((m) => ({ id: m.id as string, nombre: m.nombre as string, descripcion: (m.descripcion as string | null) ?? null, precio: m.precio === null ? null : Number(m.precio), modo: m.modo_precio as 'persona' | 'reserva', turnos: (m.turnos as string[] | null) ?? [] }))
  // shows del local (módulo "Shows"): si el día que elige el cliente tiene uno, el sitio le muestra su foto y su información
  let showsWeb: ShowWeb[] = []
  if (resolverModulos(negocio.modulos).shows) {
    const [{ data: sh }, { data: ubTodas }] = await Promise.all([
      admin.from('shows').select('id, titulo, descripcion, imagen_path, fecha, hora, ubicacion_id, modalidad, enlace, turnos').eq('negocio_id', negocio.id).eq('visible', true).gte('fecha', hoyEn(negocio.zona_horaria as string)).order('fecha').order('hora').limit(300),
      admin.from('ubicaciones').select('id, nombre').eq('negocio_id', negocio.id),
    ])
    const nombreUbic = new Map((ubTodas ?? []).map((u) => [u.id as string, u.nombre as string]))
    showsWeb = (sh ?? []).map((s) => ({ id: s.id as string, titulo: s.titulo as string, descripcion: (s.descripcion as string | null) ?? null, img: urlImagen(s.imagen_path as string | null), fecha: s.fecha as string, hora: (s.hora as string | null) ?? null, ubicacion: s.ubicacion_id ? nombreUbic.get(s.ubicacion_id as string) ?? null : null, modalidad: s.modalidad as ShowWeb['modalidad'], enlace: (s.enlace as string | null) ?? null, turnos: ((s.turnos as string[] | null) ?? []) }))
  }
  // Sedes: si el negocio tiene, el cliente elige una y todo sale de lo que esa sede tiene activo (su WhatsApp, ubicaciones, plano, horarios)
  const { data: info } = await admin.rpc('web_sedes_info', { p: { negocio: slugNegocio } })
  let sedes = ((info as { sedes?: SedeWeb[] } | null)?.sedes ?? []) as SedeWeb[]
  if (sitio.sedesIds) { sedes = sedes.filter((s) => sitio.sedesIds!.includes(s.id)); if (sedes.length === 0) notFound() }   // dirección de una sede o de un sitio agrupado: solo esas sedes (si ninguna se ofrece, no hay sitio)
  const tieneSedes = (info as { tiene_sedes?: boolean } | null)?.tiene_sedes === true
  // negocio SIN sedes que toma reservas sin WhatsApp (interruptor del negocio): se pide el teléfono y la reserva queda registrada, sujeta a confirmación
  const sinWaNegocio = !tieneSedes && (info as { sin_whatsapp?: boolean } | null)?.sin_whatsapp === true
  // sin ningún WhatsApp al que escribir (el de la sede o el del negocio) nadie podría confirmar la solicitud (salvo que el local tome reservas sin WhatsApp)
  if (tieneSedes ? sedes.length === 0 : !/\d{6,}/.test(String(negocio.whatsapp_nro ?? '')) && !sinWaNegocio) notFound()
  // los tipos que se ofrecen, con el nombre y el orden del catálogo del negocio (los desactivados no se ofrecen)
  const catalogo = (cat ?? []) as { clave: string; etiqueta: string; activo: boolean; modo: 'siempre' | 'semana' | 'fechas'; dias_semana: number[] | null; fechas: string[] | null; desde?: string | null; hasta?: string | null; fechas_extra?: string[] | null; fechas_excluidas?: string[] | null; descripcion?: string | null }[]
  // una sede puede ofrecer otros tipos y en otros días (lo que no cambia lo hereda del negocio)
  const armarTipos = (lista: string[] | null | undefined, cat2: typeof catalogo): TipoWeb[] => {
    const elegidos = lista?.length ? lista : ['comun']
    let r: TipoWeb[] = cat2.filter((t) => t.activo && elegidos.includes(t.clave)).map((t) => ({ value: t.clave, label: t.etiqueta, modo: t.modo, dias_semana: t.dias_semana ?? [], fechas: t.fechas ?? [], desde: t.desde ?? null, hasta: t.hasta ?? null, fechas_extra: t.fechas_extra ?? [], fechas_excluidas: t.fechas_excluidas ?? [], ...(promosActivo ? { descripcion: t.descripcion ?? null, opciones: promosDe(t.clave) } : {}) }))
    if (r.length === 0) r = elegidos.filter((t) => !cat2.some((c) => c.clave === t && !c.activo)).map((t) => ({ value: t, label: labelTipo(t), modo: 'siempre' as const, dias_semana: [], fechas: [] }))
    if (r.length === 0) r = [{ value: 'comun', label: 'Común', modo: 'siempre', dias_semana: [], fechas: [] }]
    return r
  }
  const tipos = armarTipos(cfg.tipos as string[] | null, catalogo)
  const porSede: Record<string, { cfg: Record<string, unknown>; tipos: TipoWeb[] }> = {}
  for (const c of (cfgSedes ?? []) as { sucursal_id: string; web: Record<string, unknown> | null; tipos: Record<string, { activo?: boolean; modo?: 'siempre' | 'semana' | 'fechas'; dias_semana?: number[]; fechas?: string[]; desde?: string | null; hasta?: string | null; fechas_extra?: string[]; fechas_excluidas?: string[] }> | null }[]) {
    const w = c.web ?? {}, ovT = c.tipos ?? {}
    const cfgPropia = Object.fromEntries(CLAVES_CFG_SEDE.filter((k) => k in w).map((k) => [k, w[k]]))
    const catSede = catalogo.map((t) => { const o = ovT[t.clave]; return o ? { ...t, activo: o.activo === false ? false : t.activo, modo: o.modo ?? t.modo, dias_semana: o.dias_semana ?? t.dias_semana, fechas: o.fechas ?? t.fechas, desde: 'desde' in o ? o.desde ?? null : t.desde, hasta: 'hasta' in o ? o.hasta ?? null : t.hasta, fechas_extra: o.fechas_extra ?? t.fechas_extra, fechas_excluidas: o.fechas_excluidas ?? t.fechas_excluidas } : t })
    if (Object.keys(cfgPropia).length > 0 || 'tipos' in w || Object.keys(ovT).length > 0) porSede[c.sucursal_id] = { cfg: cfgPropia, tipos: armarTipos('tipos' in w ? (w.tipos as string[]) : (cfg.tipos as string[] | null), catSede) }
  }
  // Sedes con sitio propio (config de la sede: `redirigir_a`): solo dominios nuestros, y solo cuando este sitio ofrece varias sedes
  const HOSTS_REDIRECCION = new Set(['reservas.ristosuite.app', 'crm.ristosuite.app'])
  const redirecciones: Record<string, string> = {}
  if (tieneSedes && sedes.length > 1) {
    for (const c of (cfgSedes ?? []) as { sucursal_id: string; web: Record<string, unknown> | null }[]) {
      const destino = c.web?.redirigir_a
      if (typeof destino !== 'string' || !sedes.some((s) => s.id === c.sucursal_id)) continue
      try { const u = new URL(destino); if (u.protocol === 'https:' && HOSTS_REDIRECCION.has(u.host)) redirecciones[c.sucursal_id] = u.toString() } catch { /* dirección inválida: se ignora */ }
    }
  }
  // Sitio de UNA sola sede: puede ofrecer las otras sedes del grupo (config de la sede: `sedes_hermanas` = [{ nombre, url }]) para pasar a su sitio
  const hermanas: { nombre: string; url: string; direccion?: string; maps_url?: string; propia?: boolean }[] = []
  // Negocios sin sedes que comparten sitio con otros (Cosme Alberdi / Cosme Río): `negocios.modulos.sitio_sedes` = [{ nombre, propia?: true, url?, direccion?, maps_url? }] en el orden en que se muestran; la propia queda marcada y las otras llevan a su sitio
  if (!sitio.sedeFija && !tieneSedes) {
    const lista = (negocio.modulos as { sitio_sedes?: unknown } | null)?.sitio_sedes
    if (Array.isArray(lista) && lista.length >= 2 && lista.length <= 5) {
      const https = (v: unknown) => { try { return typeof v === 'string' && new URL(v).protocol === 'https:' } catch { return false } }
      const candidatas: typeof hermanas = []
      for (const h of lista as { nombre?: unknown; url?: unknown; direccion?: unknown; maps_url?: unknown; propia?: unknown }[]) {
        if (typeof h?.nombre !== 'string' || h.nombre.length > 40) continue
        const direccion = typeof h.direccion === 'string' && h.direccion.length <= 120 ? h.direccion : undefined
        if (h.propia === true) { candidatas.push({ nombre: h.nombre, url: '', propia: true, ...(direccion ? { direccion } : {}), ...(https(h.maps_url) ? { maps_url: h.maps_url as string } : {}) }); continue }
        try { const u = new URL(String(h.url)); if (u.protocol === 'https:' && HOSTS_REDIRECCION.has(u.host)) candidatas.push({ nombre: h.nombre, url: u.toString(), ...(direccion ? { direccion } : {}) }) } catch { /* dirección inválida: se ignora */ }
      }
      if (candidatas.length >= 2 && candidatas.filter((h) => h.propia).length === 1) hermanas.push(...candidatas)
    }
  }
  if (sitio.sedeFija) {
    const lista = ((cfgSedes ?? []) as { sucursal_id: string; web: Record<string, unknown> | null }[]).find((c) => c.sucursal_id === sitio.sedeFija!.id)?.web?.sedes_hermanas
    if (Array.isArray(lista)) {
      for (const h of lista.slice(0, 5) as { nombre?: unknown; url?: unknown; direccion?: unknown }[]) {
        if (typeof h?.nombre !== 'string' || typeof h?.url !== 'string' || h.nombre.length > 40) continue
        const direccion = typeof h.direccion === 'string' && h.direccion.length <= 120 ? h.direccion : undefined
        try { const u = new URL(h.url); if (u.protocol === 'https:' && HOSTS_REDIRECCION.has(u.host)) hermanas.push({ nombre: h.nombre, url: u.toString(), ...(direccion ? { direccion } : {}) }) } catch { /* dirección inválida: se ignora */ }
      }
    }
  }
  const marca = sitio.marca
  const vars = variablesMarca(marca)
  return (
    <div style={estiloFuente(marca.fuente)}>
    {vars && <style>{`:root{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';')}}`}</style>}
    <ReservarPublico demo={slugNegocio === SLUG_DEMO} slug={slugNegocio} listaEspera={resolverModulos(negocio.modulos).lista_espera} sinWhatsappNegocio={sinWaNegocio} marca={{ ...marca, logo_url: urlAbsoluta(marca.logo_url), ornamento_url: urlAbsoluta(marca.ornamento_url), videos: marca.videos?.map((v) => urlAbsoluta(v) as string) ?? null, video_poster: urlAbsoluta(marca.video_poster) }} logoRisto={`${origenCrm()}/logo.jpeg`} nombre={sitio.nombre} tituloSitio={sitio.titulo} subtituloSitio={sitio.subtitulo} ubicaciones={(ubs ?? []).filter((u) => !esComodin(u.nombre as string)).map((u) => ({ nombre: u.nombre as string, sucursal_id: (u.sucursal_id as string | null) ?? null }))} sedes={tieneSedes ? sedes : []} tipos={tipos} shows={showsWeb} porSede={porSede} redirecciones={redirecciones} hermanas={hermanas} selectorSutil={(negocio.modulos as Record<string, unknown> | null)?.sede_selector === 'sutil'} cerrados={((cal as { cerrados?: Record<string, string[]> } | null)?.cerrados) ?? {}} avisos={((cal as { avisos?: Record<string, { fecha: string; desde?: string; hasta?: string; motivo: string; ubicaciones?: string[] }[]> } | null)?.avisos) ?? {}} sinTurno={((cal as { sin_turno?: Record<string, Record<string, string[]>> } | null)?.sin_turno) ?? {}}
      menus={menus} cfg={cfgSitio(cfg)}
      hoy={hoyEn(negocio.zona_horaria as string)} whatsapp={String(negocio.whatsapp_nro ?? '')} variante={varianteDe(negocio.zona_horaria as string)} formato={formatoHoraDe(negocio.zona_horaria as string)} />
    </div>
  )
}
