'use server'

import { UUID } from '@/lib/validar'
import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { getContexto } from '@/lib/context'
import { falloAlcance } from '@/lib/config-tecnica'
import type { ModoPrecio } from '@/lib/promos'
import { limpiarTurnosShow } from '@/lib/shows'
import type { ActionResult } from './actions'

const fail = (error: string): ActionResult => ({ ok: false, error })

export interface PrecioEspecialEntrada { desde: string; hasta: string; precio: string; tachado?: string; motivo: string }
export interface PromoEntrada { id: string; nombre: string; descripcion: string; precio: string; modo_precio: ModoPrecio; activa: boolean; especiales?: PrecioEspecialEntrada[] }
export interface PromosTipoEntrada { clave: string; descripcion: string; promos: PromoEntrada[] }

/** "15000", "15.000", "15.000,50", "$ 15000" → 15000 / 15000 / 15000.5 / 15000. Vacío = sin precio (a consultar). NaN si no se entiende. */
function leerPrecio(t: string): number | null {
  const s = String(t ?? '').replace(/[$\s]/g, '')
  if (!s) return null
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s)
  return Number.isFinite(n) && n >= 0 && n < 100000000 ? Math.round(n * 100) / 100 : NaN
}

/**
 * Guarda la descripción de cada tipo de reserva y sus promos. Se guarda solo mientras se edita (por eso la invalidación del sitio público va en after()).
 * Las promos que ya no están en la lista se borran; lo ya reservado conserva su promo (queda anotada en cada reserva).
 */
export async function guardarPromosReserva(tipos: PromosTipoEntrada[]): Promise<ActionResult> {
  const ctx = await getContexto()
  if (!ctx.modulosActivos.promos) return fail('Este negocio no tiene el módulo de promos')
  if (!ctx.puedeAdministrar) return fail('Solo dueños y administradores pueden cambiar las promos')
  { const e = falloAlcance(ctx); if (e) return fail(e) }
  if (!Array.isArray(tipos) || tipos.length > 40) return fail('Los datos de las promos no son válidos')
  const { data: existentes } = await ctx.supabase.from('reserva_tipos').select('clave').eq('negocio_id', ctx.negocio.id)
  const claves = new Set((existentes ?? []).map((t) => t.clave as string))
  const vistos = new Set<string>()
  const especialesFilas: { negocio_id: string; opcion_id: string; fecha_desde: string; fecha_hasta: string; precio: number; precio_tachado: number | null; motivo: string | null }[] = []
  const filas: { id: string; negocio_id: string; tipo_clave: string; nombre: string; descripcion: string | null; precio: number | null; modo_precio: ModoPrecio; activa: boolean; orden: number }[] = []
  for (const t of tipos) {
    if (!claves.has(t.clave)) continue   // un tipo que todavía no se guardó o ya no existe: se ignora
    if (String(t.descripcion ?? '').length > 400) return fail('La descripción de un tipo puede tener hasta 400 letras')
    if ((t.promos ?? []).length > 12) return fail('Hasta 12 promos por tipo')
    for (const [i, p] of (t.promos ?? []).entries()) {
      const nombre = String(p.nombre ?? '').trim()
      if (!UUID.test(String(p.id))) return fail('Hay una promo con un dato no válido')
      if (vistos.has(p.id)) return fail('Hay una promo repetida')
      vistos.add(p.id)
      if (nombre.length < 1 || nombre.length > 60) return fail('Cada promo necesita un nombre (hasta 60 letras)')
      if (String(p.descripcion ?? '').length > 400) return fail(`La descripción de “${nombre}” puede tener hasta 400 letras`)
      const precio = leerPrecio(p.precio)
      if (Number.isNaN(precio)) return fail(`El precio de “${nombre}” no es válido (ej. 15000)`)
      if (p.modo_precio !== 'persona' && p.modo_precio !== 'reserva') return fail(`El precio de “${nombre}” tiene que ser por persona o por reserva`)
      // precios especiales por fecha: cada uno con su período (hasta vacío = solo ese día) y sin pisarse entre sí
      const esp = (p.especiales ?? []).map((e) => ({ desde: String(e.desde ?? ''), hasta: String(e.hasta ?? '') || String(e.desde ?? ''), precio: leerPrecio(e.precio), tachado: leerPrecio(String(e.tachado ?? '')), motivo: String(e.motivo ?? '').trim() }))
      if (esp.length > 30) return fail(`“${nombre}” puede tener hasta 30 precios especiales`)
      for (const e of esp) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(e.desde) || !/^\d{4}-\d{2}-\d{2}$/.test(e.hasta) || Number.isNaN(Date.parse(e.desde)) || Number.isNaN(Date.parse(e.hasta))) return fail(`Hay una fecha no válida en los precios especiales de “${nombre}”`)
        if (e.hasta < e.desde) return fail(`En “${nombre}”, un precio especial termina antes de empezar`)
        if (e.precio === null || Number.isNaN(e.precio)) return fail(`En “${nombre}”, cada precio especial necesita un precio válido (ej. 15000)`)
        if (Number.isNaN(e.tachado)) return fail(`En “${nombre}”, el precio tachado no es válido (ej. 20000)`)
        if (e.tachado !== null && e.tachado <= e.precio) return fail(`En “${nombre}”, el precio tachado tiene que ser mayor que el precio especial`)
        if (e.motivo.length > 40) return fail(`El motivo de un precio especial de “${nombre}” puede tener hasta 40 letras`)
      }
      const ordenadas = [...esp].sort((a, b) => a.desde.localeCompare(b.desde))
      for (let k = 1; k < ordenadas.length; k++) if (ordenadas[k].desde <= ordenadas[k - 1].hasta) return fail(`En “${nombre}”, dos precios especiales se pisan en las fechas`)
      for (const e of esp) especialesFilas.push({ negocio_id: ctx.negocio.id, opcion_id: p.id, fecha_desde: e.desde, fecha_hasta: e.hasta, precio: e.precio as number, precio_tachado: e.tachado, motivo: e.motivo || null })
      filas.push({ id: p.id, negocio_id: ctx.negocio.id, tipo_clave: t.clave, nombre, descripcion: String(p.descripcion ?? '').trim() || null, precio, modo_precio: p.modo_precio, activa: !!p.activa, orden: i })
    }
  }
  for (const t of tipos.filter((x) => claves.has(x.clave))) {
    const { error } = await ctx.supabase.from('reserva_tipos').update({ descripcion: String(t.descripcion ?? '').trim() || null }).eq('negocio_id', ctx.negocio.id).eq('clave', t.clave)
    if (error) return fail('No se pudo guardar la descripción de un tipo')
  }
  if (filas.length) {
    const { error } = await ctx.supabase.from('reserva_tipo_opciones').upsert(filas, { onConflict: 'id' })
    if (error) return fail('No se pudieron guardar las promos')
  }
  // precios especiales de las promos que llegaron: se reemplazan por los de la pantalla
  if (filas.length) {
    const { error: eb } = await ctx.supabase.from('reserva_opcion_precios').delete().eq('negocio_id', ctx.negocio.id).in('opcion_id', filas.map((f) => f.id))
    if (eb) return fail('No se pudieron guardar los precios especiales')
    if (especialesFilas.length) {
      const { error: ei } = await ctx.supabase.from('reserva_opcion_precios').insert(especialesFilas)
      if (ei) return fail('No se pudieron guardar los precios especiales')
    }
  }
  // las promos que se sacaron de la lista (solo de los tipos que llegaron)
  for (const t of tipos.filter((x) => claves.has(x.clave))) {
    const quedan = filas.filter((f) => f.tipo_clave === t.clave).map((f) => f.id)
    let q = ctx.supabase.from('reserva_tipo_opciones').delete().eq('negocio_id', ctx.negocio.id).eq('tipo_clave', t.clave)
    if (quedan.length) q = q.not('id', 'in', `(${quedan.join(',')})`)
    const { error } = await q
    if (error) return fail('No se pudo quitar una promo')
  }
  const slug = ctx.negocio.slug
  after(() => revalidatePath(`/reservar/${slug}`))
  return { ok: true }
}

export interface MenuGrupoEntrada { id: string; nombre: string; descripcion: string; precio: string; modo_precio: ModoPrecio; activa: boolean; /** Turnos en los que se ofrece (vacío = en todos). */ turnos: string[] }

/**
 * Guarda los menús para grupos: desde cuántas personas se muestran (vacío = apagado) y desde cuántas son obligatorios (vacío = nunca), la aclaración general,
 * la recomendación y la opción «pedir de la carta» (para cuando es opcional) y la lista de menús con sus turnos. Se guarda solo mientras se edita.
 * Los menús que ya no están en la lista se borran; lo ya reservado conserva el menú anotado en sus observaciones.
 */
export async function guardarMenusGrupo(d: { desde: string; obligatorio: string; recomendacion: string; carta: boolean; nota: string; menus: MenuGrupoEntrada[] }): Promise<ActionResult> {
  const ctx = await getContexto()
  if (!ctx.modulosActivos.reservas) return fail('Este negocio no tiene reservas')
  if (!ctx.puedeAdministrar) return fail('Solo dueños y administradores pueden cambiar los menús')
  { const e = falloAlcance(ctx); if (e) return fail(e) }
  const menus = Array.isArray(d?.menus) ? d.menus : null
  if (!menus || menus.length > 12) return fail('Hasta 12 menús')
  const txt = String(d.desde ?? '').trim()
  const desde = txt === '' ? null : Number(txt)
  if (desde !== null && (!Number.isInteger(desde) || desde < 2 || desde > 500)) return fail('La cantidad de personas tiene que estar entre 2 y 500')
  const txtOblig = String(d.obligatorio ?? '').trim()
  const obligatorio = txtOblig === '' ? null : Number(txtOblig)
  if (obligatorio !== null && (!Number.isInteger(obligatorio) || obligatorio < 2 || obligatorio > 500)) return fail('La cantidad desde la que es obligatorio tiene que estar entre 2 y 500')
  const recomendacion = String(d.recomendacion ?? '').trim()
  if (recomendacion.length > 300) return fail('La recomendación puede tener hasta 300 letras')
  const nota = String(d.nota ?? '').trim()
  if (nota.length > 500) return fail('La aclaración puede tener hasta 500 letras')
  const vistos = new Set<string>()
  const filas: { id: string; negocio_id: string; nombre: string; descripcion: string | null; precio: number | null; modo_precio: ModoPrecio; activa: boolean; orden: number; turnos: string[] | null }[] = []
  for (const [i, m] of menus.entries()) {
    const nombre = String(m.nombre ?? '').trim()
    if (!UUID.test(String(m.id))) return fail('Hay un menú con un dato no válido')
    if (vistos.has(m.id)) return fail('Hay un menú repetido')
    vistos.add(m.id)
    if (nombre.length < 1 || nombre.length > 60) return fail('Cada menú necesita un nombre (hasta 60 letras)')
    if (String(m.descripcion ?? '').length > 400) return fail(`La descripción de “${nombre}” puede tener hasta 400 letras`)
    const precio = leerPrecio(m.precio)
    if (Number.isNaN(precio)) return fail(`El precio de “${nombre}” no es válido (ej. 25000)`)
    if (m.modo_precio !== 'persona' && m.modo_precio !== 'reserva') return fail(`El precio de “${nombre}” tiene que ser por persona o por reserva`)
    const turnos = limpiarTurnosShow(Array.isArray(m.turnos) ? m.turnos : [])
    filas.push({ id: m.id, negocio_id: ctx.negocio.id, nombre, descripcion: String(m.descripcion ?? '').trim() || null, precio, modo_precio: m.modo_precio, activa: !!m.activa, orden: i, turnos: turnos.length ? turnos : null })
  }
  // los menús que ya no están en la lista
  let q = ctx.supabase.from('reserva_menus_grupo').delete().eq('negocio_id', ctx.negocio.id)
  if (filas.length) q = q.not('id', 'in', `(${filas.map((f) => f.id).join(',')})`)
  const { error: ed } = await q
  if (ed) return fail('No se pudo quitar un menú')
  if (filas.length) {
    const { error } = await ctx.supabase.from('reserva_menus_grupo').upsert(filas, { onConflict: 'id' })
    if (error) return fail('No se pudieron guardar los menús')
  }
  const { error: ec } = await ctx.supabase.from('reservas_web_config').update({ menu_grupo_desde: desde, menu_grupo_obligatorio_desde: obligatorio, menu_grupo_recomendacion: recomendacion || null, menu_grupo_carta: d.carta === true, menu_grupo_nota: nota || null }).eq('negocio_id', ctx.negocio.id)
  if (ec) return fail('No se pudo guardar la cantidad de personas o la aclaración')
  const slug = ctx.negocio.slug
  after(() => revalidatePath(`/reservar/${slug}`))
  return { ok: true }
}
