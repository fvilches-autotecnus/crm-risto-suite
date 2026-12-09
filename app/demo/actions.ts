'use server'

import { revalidatePath } from 'next/cache'
import { getContexto } from '@/lib/context'
import { createAdminClient } from '@/lib/supabase/server'
import { dinero } from '@/lib/pedidos'
import { fechaLarga, hoyEn } from '@/lib/fechas'
import { SLUG_DEMO } from '@/lib/demo'

/** Lo que devuelve cada paso de la demo: datos para escribir en el chat, o un error en castellano. */
export type ResultadoDemo = { ok: true; datos: Record<string, string> } | { ok: false; error: string }

/** Solo el superadmin, y siempre sobre el negocio "demo": estas acciones nunca tocan un negocio real. */
async function negocioDemo() {
  const ctx = await getContexto()
  if (!ctx.esSuperadmin) return null
  const demo = ctx.negocios.find((n) => n.slug === SLUG_DEMO)
  return demo ? { ctx, demo } : null
}

/** Arma (o rearma) el negocio de demostración: borra el anterior con todo lo cargado en la presentación y lo vuelve a sembrar. */
export async function reiniciarDemo(): Promise<ResultadoDemo> {
  const ctx = await getContexto()
  if (!ctx.esSuperadmin) return { ok: false, error: 'Solo el superadmin puede preparar la demo.' }
  const { data, error } = await ctx.supabase.rpc('demo_reiniciar')
  if (error) return { ok: false, error: error.code === '42883' || error.code === 'PGRST202' ? 'La base todavía no tiene la función de la demo (falta aplicar la migración 0133).' : 'No se pudo preparar la demo. Probá de nuevo.' }
  revalidatePath('/', 'layout')
  const r = data as { reservas?: number; pedidos?: number } | null
  return { ok: true, datos: { reservas: String(r?.reservas ?? 0), pedidos: String(r?.pedidos ?? 0) } }
}

/** La reserva del chat de WhatsApp: queda en el CRM igual que una tomada por el bot (estado «nueva», pendiente de confirmar). */
export async function reservaDeChat(d: { nombre: string; personas: number; hora: string; ubicacion: string }): Promise<ResultadoDemo> {
  const x = await negocioDemo()
  if (!x) return { ok: false, error: 'No hay negocio de demostración.' }
  const nombre = d.nombre.trim().slice(0, 40) || 'Carla'
  const personas = Number.isInteger(d.personas) && d.personas >= 1 && d.personas <= 12 ? d.personas : 4
  const hora = /^\d{2}:\d{2}$/.test(d.hora) ? d.hora : '21:00'
  const ubicacion = d.ubicacion === 'Salón' ? 'Salón' : 'Terraza'
  const fecha = hoyEn(x.demo.zona_horaria)   // para hoy: así aparece en la vista por defecto de Reservas
  const { data, error } = await createAdminClient().from('reservas').insert({
    negocio_id: x.demo.id, cliente_nombre: nombre, cliente_telefono: '5491155559001', fecha, hora, cantidad_personas: personas,
    tipo_reserva: 'comun', estado: 'nueva', es_manual: false, ubicacion, texto_original: `Reserva por WhatsApp (demo): ${nombre}, ${personas} personas`,
  }).select('numero').single()
  if (error || !data) return { ok: false, error: 'No se pudo registrar la reserva de la demo.' }
  revalidatePath('/reservas')
  return { ok: true, datos: { numero: String(data.numero), fecha: fechaLarga(fecha), hora: hora, personas: String(personas), ubicacion, nombre } }
}

/** El pedido del chat de WhatsApp: llega a Pedidos como «nuevo», con los productos y precios reales de la carta del demo. */
export async function pedidoDeChat(d: { items: { nombre: string; cantidad: number }[]; medio: 'efectivo' | 'transferencia' }): Promise<ResultadoDemo> {
  const x = await negocioDemo()
  if (!x) return { ok: false, error: 'No hay negocio de demostración.' }
  const admin = createAdminClient()
  const nombres = d.items.map((i) => i.nombre)
  const { data: prods } = await admin.from('carta_productos').select('id, nombre, precio').eq('negocio_id', x.demo.id).in('nombre', nombres)
  const lineas = d.items.flatMap((i) => {
    const p = (prods ?? []).find((q) => q.nombre === i.nombre)
    const cantidad = Number.isInteger(i.cantidad) && i.cantidad >= 1 && i.cantidad <= 10 ? i.cantidad : 1
    return p && p.precio != null ? [{ id: p.id as string, nombre: p.nombre as string, precio: Number(p.precio), cantidad }] : []
  })
  if (lineas.length === 0) return { ok: false, error: 'No se encontraron los productos del pedido en la carta del demo (¿se editó la carta?). Reiniciá la demo.' }
  const subtotal = lineas.reduce((s, l) => s + l.precio * l.cantidad, 0)
  const efectivo = d.medio !== 'transferencia'
  const { data: ped, error } = await admin.from('pedidos').insert({
    negocio_id: x.demo.id, nombre: 'Carla', telefono: '5491155559001', tipo: 'retiro', entrega: 'retiro', entrega_nombre: 'RETIRO EN LOCAL',
    medio_pago: efectivo ? 'efectivo' : 'transferencia', medio_pago_nombre: efectivo ? 'EFECTIVO' : 'TRANSFERENCIA', estado: 'nuevo', subtotal, envio: 0, total: subtotal, origen: 'bot',
  }).select('id, numero').single()
  if (error || !ped) return { ok: false, error: 'No se pudo registrar el pedido de la demo.' }
  const { error: eItems } = await admin.from('pedido_items').insert(lineas.map((l) => ({ pedido_id: ped.id, negocio_id: x.demo.id, producto_id: l.id, nombre: l.nombre, precio_unit: l.precio, cantidad: l.cantidad, subtotal: l.precio * l.cantidad })))
  if (eItems) { await admin.from('pedidos').delete().eq('id', ped.id); return { ok: false, error: 'No se pudo registrar el pedido de la demo.' } }
  revalidatePath('/pedidos')
  return { ok: true, datos: { numero: String(ped.numero), total: dinero(subtotal), detalle: lineas.map((l) => `• ${l.cantidad} × ${l.nombre}`).join('\n'), medio: efectivo ? 'Efectivo' : 'Transferencia' } }
}
