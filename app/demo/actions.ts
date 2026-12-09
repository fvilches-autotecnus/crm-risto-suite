'use server'

import { revalidatePath } from 'next/cache'
import { getContexto } from '@/lib/context'
import { createAdminClient } from '@/lib/supabase/server'
import { dinero, type EstadoPedido } from '@/lib/pedidos'
import { mensajeClientePedido } from '@/lib/notify-pedidos'
import { fechaLarga } from '@/lib/fechas'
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

/**
 * Arma (o rearma) el negocio de demostración: borra el anterior con todo lo cargado en la presentación y lo vuelve a sembrar.
 * Con `origenId` le copia el aspecto (carta, ubicaciones, horarios, marca) de ese negocio real; lo que se cargue en la demo igual queda en el negocio «Demo».
 */
export async function reiniciarDemo(origenId?: string | null): Promise<ResultadoDemo> {
  const ctx = await getContexto()
  if (!ctx.esSuperadmin) return { ok: false, error: 'Solo el superadmin puede preparar la demo.' }
  if (origenId && !ctx.negocios.some((n) => n.id === origenId && n.slug !== SLUG_DEMO)) return { ok: false, error: 'Ese negocio no está disponible.' }
  const { data, error } = await ctx.supabase.rpc('demo_reiniciar', origenId ? { p_origen: origenId } : undefined)
  if (error) return { ok: false, error: error.code === '42883' || error.code === 'PGRST202' ? 'La base todavía no tiene la función de la demo (falta aplicar la migración 0135).' : 'No se pudo preparar la demo. Probá de nuevo.' }
  revalidatePath('/', 'layout')
  const r = data as { reservas?: number; pedidos?: number; nombre?: string } | null
  return { ok: true, datos: { reservas: String(r?.reservas ?? 0), pedidos: String(r?.pedidos ?? 0), nombre: r?.nombre ?? 'Demo Resto' } }
}

/**
 * El mensaje de WhatsApp que el cliente manda al terminar el sitio de reservas. Hace lo mismo que el bot real (bot_reserva_web_confirmar):
 * con el código del mensaje registra la reserva con el teléfono de quien escribe y devuelve el texto que el bot le contesta y el link para gestionarla.
 */
export async function confirmarReservaDeSitio(mensaje: string): Promise<{ ok: boolean; mensaje: string; link: string | null; numero: number | null }> {
  const x = await negocioDemo()
  if (!x) return { ok: false, mensaje: 'No hay negocio de demostración.', link: null, numero: null }
  const { data, error } = await createAdminClient().rpc('bot_reserva_web_confirmar', { p: { negocio: SLUG_DEMO, telefono: '5491155559001', mensaje: String(mensaje).slice(0, 2000) } })
  const r = data as { ok?: boolean; mensaje?: string; link_gestion?: string; registrada?: boolean; numero?: number } | null
  if (error || !r) return { ok: false, mensaje: 'No se pudo confirmar la reserva de la demo.', link: null, numero: null }
  revalidatePath('/reservas')
  return { ok: r.registrada === true, mensaje: r.mensaje ?? '', link: r.link_gestion ?? null, numero: r.numero ?? null }
}

export interface ItemChat { nombre: string; cantidad: number }

/** Los 2 productos del pedido del chat: salen de la carta del negocio (uno de una categoría del medio y otro de la última, por ejemplo un plato y una bebida), así sirve con cualquier carta. */
export async function productosDeChat(): Promise<ItemChat[]> {
  const x = await negocioDemo()
  if (!x) return []
  const admin = createAdminClient()
  const [{ data: cats }, { data: prods }] = await Promise.all([
    admin.from('carta_categorias').select('id').eq('negocio_id', x.demo.id).eq('visible', true).order('orden'),
    admin.from('carta_productos').select('nombre, categoria_id').eq('negocio_id', x.demo.id).eq('visible', true).eq('disponible', true).eq('solo_local', false).not('precio', 'is', null).order('orden'),
  ])
  const lista = (prods ?? []) as { nombre: string; categoria_id: string }[]
  const primeroDe = (cid: string | undefined) => lista.find((p) => p.categoria_id === cid)
  const ids = ((cats ?? []) as { id: string }[]).map((c) => c.id)
  const a = primeroDe(ids[Math.min(1, ids.length - 1)]) ?? lista[0]
  const b = primeroDe(ids[ids.length - 1]) ?? lista[1]
  return [a, b && b.nombre !== a?.nombre ? b : lista.find((p) => p.nombre !== a?.nombre)].flatMap((p) => (p ? [{ nombre: p.nombre, cantidad: 2 }] : []))
}

/** El pedido del chat de WhatsApp: llega a Pedidos como «nuevo», con los productos y precios reales de la carta del demo. */
export async function pedidoDeChat(d: { items: ItemChat[]; medio: 'efectivo' | 'transferencia' }): Promise<ResultadoDemo> {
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

// ---------------------------------------------------------------------------------------------------------------------------------
// Avisos al cliente cuando cambia el estado (lo que en un local real mandan el CRM y el bot por WhatsApp)
// ---------------------------------------------------------------------------------------------------------------------------------
export interface AvisoEstado { estado: string; texto: string | null }

/** Estados de pedido que avisan en la demo (todos menos «nuevo», que ya se confirmó en el chat). */
const AVISAN_PEDIDO: EstadoPedido[] = ['aceptado', 'preparando', 'listo', 'en_camino', 'entregado', 'cancelado']

/** Aviso genérico de reserva: el CRM manda los datos y el bot arma el texto, así que cada local lo redacta a su manera; este es uno neutro. */
function textoReserva(r: { numero: number; estado: string; cliente_nombre: string | null; fecha: string | null; hora: string | null; cantidad_personas: number | null; ubicacion: string | null; motivo_cancelacion: string | null }): string | null {
  const pila = (r.cliente_nombre ?? '').trim().split(/\s+/)[0]
  const nombre = pila ? pila.charAt(0).toUpperCase() + pila.slice(1).toLowerCase() : ''
  if (r.estado === 'confirmada') {
    return [`✅ ¡Hola${nombre ? `, ${nombre}` : ''}! Tu reserva #${r.numero} está *confirmada*.`, '', ...(r.fecha ? [`📅 ${fechaLarga(r.fecha)}`] : []), ...(r.hora ? [`🕘 ${r.hora.slice(0, 5)} hs`] : []), ...(r.cantidad_personas ? [`👥 ${r.cantidad_personas} personas`] : []), ...(r.ubicacion ? [`📍 ${r.ubicacion}`] : []), '', '¡Te esperamos!'].join('\n')
  }
  if (r.estado === 'cancelada') {
    return `🔴 Tu reserva #${r.numero} fue *cancelada*.${r.motivo_cancelacion ? `
Motivo: ${r.motivo_cancelacion}` : ''}

Si querés, podés hacer una nueva reserva desde nuestro link cuando quieras.`
  }
  return null
}

/**
 * El estado actual de la reserva y del pedido que se están mirando en el chat y, si cambió a un estado que avisa, el texto que recibiría el cliente.
 * Las reservas usan un texto genérico; los pedidos, el mismo mensaje al cliente que arma el CRM en los locales reales.
 */
export async function avisosDeEstado(seguir: { reserva?: number | null; pedido?: number | null }): Promise<{ reserva?: AvisoEstado; pedido?: AvisoEstado }> {
  const x = await negocioDemo()
  if (!x) return {}
  const admin = createAdminClient()
  const salida: { reserva?: AvisoEstado; pedido?: AvisoEstado } = {}
  if (seguir.reserva) {
    const { data: r } = await admin.from('reservas').select('numero, estado, cliente_nombre, fecha, hora, cantidad_personas, ubicacion, motivo_cancelacion').eq('negocio_id', x.demo.id).eq('numero', seguir.reserva).is('eliminado_en', null).maybeSingle()
    if (r) salida.reserva = { estado: r.estado as string, texto: textoReserva(r as Parameters<typeof textoReserva>[0]) }
  }
  if (seguir.pedido) {
    const { data: p } = await admin.from('pedidos').select('id, numero, nombre, telefono, estado, tipo, entrega_nombre, subtotal, envio, total, medio_pago, medio_pago_nombre, direccion, mesa, observaciones, motivo_cancelacion, origen').eq('negocio_id', x.demo.id).eq('numero', seguir.pedido).maybeSingle()
    if (p) {
      let texto: string | null = null
      if (AVISAN_PEDIDO.includes(p.estado as EstadoPedido)) {
        const [{ data: items }, { data: cfg }] = await Promise.all([
          admin.from('pedido_items').select('nombre, variante, cantidad, precio_unit').eq('pedido_id', p.id),
          admin.from('pedidos_config').select('tiempo_estimado').eq('negocio_id', x.demo.id).maybeSingle(),
        ])
        texto = mensajeClientePedido({
          numero: p.numero as number, nombre: p.nombre as string, telefono: p.telefono as string | null, estado: p.estado as EstadoPedido, tipo: p.tipo as 'retiro' | 'delivery' | 'mesa', entrega_nombre: p.entrega_nombre as string | null,
          subtotal: Number(p.subtotal), envio: Number(p.envio ?? 0), total: Number(p.total), medio_pago: p.medio_pago as string, medio_pago_nombre: p.medio_pago_nombre as string | null, direccion: p.direccion as string | null, mesa: p.mesa as string | null,
          observaciones: p.observaciones as string | null, motivo_cancelacion: p.motivo_cancelacion as string | null, origen: p.origen as 'web' | 'bot' | 'manual',
          items: ((items ?? []) as { nombre: string; variante: string | null; cantidad: number; precio_unit: number }[]).map((i) => ({ ...i, precio_unit: Number(i.precio_unit) })),
          tiempo_estimado: (cfg?.tiempo_estimado as string | null) ?? null, negocio: x.demo.nombre, slug: SLUG_DEMO,
        })
      }
      salida.pedido = { estado: p.estado as string, texto }
    }
  }
  return salida
}
