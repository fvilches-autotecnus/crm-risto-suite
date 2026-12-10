'use server'

import { revalidatePath } from 'next/cache'
import { getContexto } from '@/lib/context'
import { createAdminClient } from '@/lib/supabase/server'
import { dinero, type EstadoPedido } from '@/lib/pedidos'
import { mensajeClientePedido } from '@/lib/notify-pedidos'
import { fechaLarga } from '@/lib/fechas'
import { SLUG_DEMO } from '@/lib/demo'
import { origenesDeDemo } from '@/lib/demo-origenes'
import { subirImagenBucket } from '@/lib/imagenes-bucket'
import { urlImagen } from '@/lib/carta'
import { normalizarMarca } from '@/lib/marca'

/** Lo que devuelve cada paso de la demo: datos para escribir en el chat, o un error en castellano. */
export type ResultadoDemo = { ok: true; datos: Record<string, string> } | { ok: false; error: string }

/** Minutos de tolerancia que anuncia la demo en sus mensajes (los del sitio de reservas; 15 si el negocio no los tiene). */
async function toleranciaDemo(negocioId: string): Promise<number> {
  const { data } = await createAdminClient().from('reservas_web_config').select('tolerancia_min').eq('negocio_id', negocioId).maybeSingle()
  const n = Number(data?.tolerancia_min)
  return Number.isFinite(n) && n > 0 ? n : 15
}

/** Solo el superadmin o un usuario de demo, y siempre sobre el negocio "demo": estas acciones nunca tocan un negocio real. */
async function negocioDemo() {
  const ctx = await getContexto()
  if (!ctx.esSuperadmin && !ctx.esDemo) return null
  const demo = ctx.negocios.find((n) => n.slug === SLUG_DEMO)
  return demo ? { ctx, demo } : null
}

/**
 * Arma (o rearma) el negocio de demostración: borra el anterior con todo lo cargado en la presentación y lo vuelve a sembrar.
 * Con `origenId` le copia el aspecto (carta, ubicaciones, horarios, marca) de ese negocio real; lo que se cargue en la demo igual queda en el negocio «Demo».
 */
export async function reiniciarDemo(origenId?: string | null): Promise<ResultadoDemo> {
  const ctx = await getContexto()
  if (!ctx.esSuperadmin && !ctx.esDemo) return { ok: false, error: 'Solo el superadmin puede preparar la demo.' }
  // copiar el aspecto de un negocio real es solo del superadmin (un usuario de demo trabaja únicamente con «Demo Resto»)
  if (origenId && !(await origenesDeDemo(ctx)).some((n) => n.id === origenId)) return { ok: false, error: 'Ese negocio no está disponible.' }
  const { data, error } = await ctx.supabase.rpc('demo_reiniciar', origenId ? { p_origen: origenId } : undefined)
  if (error) return { ok: false, error: error.code === '42883' || error.code === 'PGRST202' ? 'La base todavía no tiene la función de la demo (falta aplicar la migración 0135).' : 'No se pudo preparar la demo. Probá de nuevo.' }
  // como en un local real: el pedido de la carta no pide teléfono y se confirma con el mensaje de WhatsApp (el chat de la demo lo emula)
  const neg = (data as { negocio_id?: string } | null)?.negocio_id
  if (neg) await createAdminClient().from('pedidos_config').update({ confirmar_whatsapp: true }).eq('negocio_id', neg)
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
  const tol = r.registrada === true && r.mensaje ? `

⏳ La tolerancia es de ${await toleranciaDemo(x.demo.id)} minutos.` : ''
  return { ok: r.registrada === true, mensaje: (r.mensaje ?? '') + tol, link: r.link_gestion ?? null, numero: r.numero ?? null }
}

/**
 * El mensaje de WhatsApp con el que el cliente confirma el pedido que armó en la carta. Hace lo mismo que el bot real (bot_pedido_web_confirmar):
 * con el código del mensaje registra el pedido con el teléfono de quien escribe. El texto de respuesta es uno genérico (cada local redacta el suyo).
 */
export async function confirmarPedidoDeSitio(mensaje: string): Promise<{ ok: boolean; mensaje: string; numero: number | null }> {
  const x = await negocioDemo()
  if (!x) return { ok: false, mensaje: 'No hay negocio de demostración.', numero: null }
  const { data, error } = await createAdminClient().rpc('bot_pedido_web_confirmar', { p: { negocio: SLUG_DEMO, telefono: '5491155559001', mensaje: String(mensaje).slice(0, 2000) } })
  const r = data as { ok?: boolean; numero?: number; total?: number; entrega_nombre?: string; medio_pago_nombre?: string; medio_pago?: string; tiempo_estimado?: string | null; items?: { nombre: string; variante: string | null; cantidad: number }[] } | null
  if (error || !r || r.ok !== true || !r.numero) return { ok: false, mensaje: 'No se pudo confirmar el pedido de la demo.', numero: null }
  revalidatePath('/pedidos')
  const detalle = (r.items ?? []).map((i) => `• ${i.cantidad} × ${i.nombre}${i.variante ? ` (${i.variante})` : ''}`).join('\n')
  const texto = [`✅ ¡Pedido #${r.numero} recibido!`, '', detalle, '', `💵 Total ${dinero(Number(r.total ?? 0))} · ${r.entrega_nombre ?? ''} · ${r.medio_pago_nombre ?? r.medio_pago ?? ''}`, ...(r.tiempo_estimado ? [`⏱️ Estará listo en ${r.tiempo_estimado}.`] : []), '', 'Seguí tu pedido acá:', `https://crm.ristosuite.app/carta/${SLUG_DEMO}/pedido?numero=${r.numero}`, '', '¡Gracias por elegirnos!'].join('\n')
  return { ok: true, mensaje: texto, numero: r.numero }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Ajustes de la demo: elegir mesa en el sitio de reservas e imagen del sitio
// ---------------------------------------------------------------------------------------------------------------------------------
const RE_IMAGEN_DEMO = /^https:\/\/[^\s"'()<>\\]+\/storage\/v1\/object\/public\/carta\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/i

/** Un salón con su plano por sector del negocio de la demo: mesas de 2, 4 y 6 lugares para que el sitio de reservas pueda mostrar el plano. */
async function sembrarPlano(negocioId: string) {
  const admin = createAdminClient()
  const { count } = await admin.from('mesas').select('id', { count: 'exact', head: true }).eq('negocio_id', negocioId)
  if (count) return
  await admin.from('salones').delete().eq('negocio_id', negocioId)   // salones sin mesas de un intento anterior
  const { data: ubs } = await admin.from('ubicaciones').select('nombre').eq('negocio_id', negocioId).eq('activo', true).order('orden')
  const sectores = ((ubs ?? []) as { nombre: string }[]).map((u) => u.nombre)
  // [numero, capacidad, x, y, forma]
  const plano: [string, number, number, number, 'cuadrada' | 'redonda'][] = [
    ['1', 2, 2, 2, 'redonda'], ['2', 2, 6, 2, 'redonda'], ['3', 4, 10, 2, 'cuadrada'], ['4', 4, 15, 2, 'cuadrada'],
    ['5', 4, 2, 7, 'cuadrada'], ['6', 6, 7, 7, 'cuadrada'], ['7', 6, 13, 7, 'cuadrada'], ['8', 2, 2, 11, 'redonda'],
  ]
  for (const [i, nombre] of sectores.entries()) {
    const { data: sal } = await admin.from('salones').insert({ negocio_id: negocioId, nombre, ubicacion: nombre, orden: i + 1, ancho: 20, alto: 14 }).select('id').single()
    if (!sal) continue
    const { error } = await admin.from('mesas').insert([
      ...plano.map(([numero, capacidad, x, y, forma]) => ({ negocio_id: negocioId, salon_id: sal.id, tipo: 'mesa', numero, capacidad, capacidad_min: 1, x, y, w: capacidad > 4 ? 4 : 2, h: 2, forma })),
      { negocio_id: negocioId, salon_id: sal.id, tipo: 'deco', numero: 'Entrada', capacidad: null, capacidad_min: 1, x: 16, y: 11, w: 3, h: 2, forma: 'cuadrada' },   // mismas columnas que las mesas: el alta en bloque las exige
    ])
    if (error) await admin.from('salones').delete().eq('id', sal.id)   // sin mesas el plano no sirve: no se deja a medias
  }
}

/**
 * Ajustes del negocio de la demo que no vienen de la siembra: reservar eligiendo mesa en el plano (enciende el módulo Salón y arma un plano si no hay)
 * y la imagen del sitio de reservas (logo/portada). Se vuelven a aplicar después de reiniciar los datos.
 */
export async function configurarDemo(d: { mesas?: boolean; imagenUrl?: string | null; nombre?: string }): Promise<{ ok: boolean; error?: string }> {
  const x = await negocioDemo()
  if (!x) return { ok: false, error: 'No hay negocio de demostración.' }
  const admin = createAdminClient()
  if (typeof d.mesas === 'boolean') {
    if (d.mesas) await sembrarPlano(x.demo.id)
    const { data: neg } = await admin.from('negocios').select('modulos').eq('id', x.demo.id).single()
    await admin.from('negocios').update({ modulos: { ...((neg?.modulos as Record<string, unknown> | null) ?? {}), mesas: d.mesas } }).eq('id', x.demo.id)
    const { error } = await admin.from('reservas_web_config').update({ elegir_mesa: d.mesas }).eq('negocio_id', x.demo.id)
    if (error) return { ok: false, error: 'No se pudo cambiar la elección de mesa.' }
  }
  if (d.imagenUrl !== undefined) {
    if (d.imagenUrl !== null && !RE_IMAGEN_DEMO.test(d.imagenUrl)) return { ok: false, error: 'La imagen no es válida.' }
    const { data: cfg } = await admin.from('reservas_web_config').select('marca').eq('negocio_id', x.demo.id).maybeSingle()
    await admin.from('reservas_web_config').update({ marca: { ...normalizarMarca(cfg?.marca), logo_url: d.imagenUrl } }).eq('negocio_id', x.demo.id)
    await admin.from('negocios').update({ logo_url: d.imagenUrl }).eq('id', x.demo.id)
  }
  if (d.nombre !== undefined) {
    // El nombre del negocio es el que muestra el WhatsApp del chat y el que encabeza el sitio de reservas.
    const nuevo = String(d.nombre).replace(/\s+/g, ' ').trim().slice(0, 40)
    if (!nuevo) return { ok: false, error: 'El nombre no puede quedar vacío.' }
    const { data: ant } = await admin.from('negocios').select('nombre').eq('id', x.demo.id).single()
    const viejo = String(ant?.nombre ?? '').replace(/ \(demo\)$/, '')
    await admin.from('negocios').update({ nombre: nuevo }).eq('id', x.demo.id)
    const { data: cfg } = await admin.from('reservas_web_config').select('subtitulo').eq('negocio_id', x.demo.id).maybeSingle()
    const sub = typeof cfg?.subtitulo === 'string' && viejo && cfg.subtitulo.includes(viejo) ? cfg.subtitulo.split(viejo).join(nuevo) : cfg?.subtitulo ?? null
    await admin.from('reservas_web_config').update({ titulo: nuevo, subtitulo: sub }).eq('negocio_id', x.demo.id)
  }
  revalidatePath('/', 'layout')
  return { ok: true }
}

/** Sube la imagen del sitio de reservas (ya achicada por el navegador) y la deja como logo del negocio de la demo. */
export async function subirImagenDemo(fd: FormData): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const x = await negocioDemo()
  if (!x) return { ok: false, error: 'No hay negocio de demostración.' }
  const r = await subirImagenBucket(x.demo.id, fd.get('archivo'), 'imagen')
  if (!r.ok) return r
  const url = urlImagen(r.path)!
  const c = await configurarDemo({ imagenUrl: url })
  return c.ok ? { ok: true, url } : { ok: false, error: c.error ?? 'No se pudo guardar la imagen.' }
}

/** Direcciones inventadas pero verosímiles para la respuesta del bot (según el país del negocio). */
const DIRECCION_BA = 'Honduras 5330, Palermo, Buenos Aires'
const DIRECCION_LIMA = 'Av. Larco 1150, Miraflores, Lima'

export interface InfoLocal { turnos: { nombre: string; desde: string; hasta: string }[]; ubicaciones: string[]; direccion: string }

/** Lo que el bot contesta en «Horarios y ubicación»: los turnos de reserva y los sectores del negocio de la demo. */
export async function infoDeChat(): Promise<InfoLocal> {
  const x = await negocioDemo()
  if (!x) return { turnos: [], ubicaciones: [], direccion: DIRECCION_BA }
  const admin = createAdminClient()
  const [{ data: cfg }, { data: ubs }, { data: neg }] = await Promise.all([
    admin.from('reservas_web_config').select('turnos, horarios').eq('negocio_id', x.demo.id).maybeSingle(),
    admin.from('ubicaciones').select('nombre').eq('negocio_id', x.demo.id).eq('activo', true).order('orden'),
    admin.from('negocios').select('zona_horaria').eq('id', x.demo.id).maybeSingle(),
  ])
  const hh = (h: unknown) => String(h).slice(0, 5)
  const turnos = (Array.isArray(cfg?.turnos) ? (cfg.turnos as { nombre?: string; horas?: string[] }[]) : [])
    .filter((t) => Array.isArray(t.horas) && t.horas.length > 0)
    .map((t) => ({ nombre: (t.nombre ?? 'Turno').toString().toLowerCase().replace(/^./, (c) => c.toUpperCase()), desde: hh(t.horas![0]), hasta: hh(t.horas![t.horas!.length - 1]) }))
  if (turnos.length === 0 && Array.isArray(cfg?.horarios) && cfg.horarios.length > 0) turnos.push({ nombre: 'Reservas', desde: hh(cfg.horarios[0]), hasta: hh(cfg.horarios[cfg.horarios.length - 1]) })
  return { turnos: turnos.slice(0, 4), ubicaciones: ((ubs ?? []) as { nombre: string }[]).map((u) => u.nombre), direccion: String(neg?.zona_horaria ?? '').includes('Lima') ? DIRECCION_LIMA : DIRECCION_BA }
}

/** La consulta del chat llega a «Consultas y reclamos» del CRM de la demo, como la guarda el bot real. */
export async function consultaDeChat(mensaje: string): Promise<{ ok: boolean; id: string | null }> {
  const x = await negocioDemo()
  if (!x) return { ok: false, id: null }
  const { data, error } = await createAdminClient().from('consultas_reclamos').insert({ negocio_id: x.demo.id, telefono: '5491155559001', nombre: 'Carla', tipo: 'consulta', mensaje: String(mensaje).slice(0, 500) || 'Consulta', estado: 'pendiente' }).select('id').single()
  if (error || !data) return { ok: false, id: null }
  revalidatePath('/consultas')
  return { ok: true, id: data.id as string }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Avisos al cliente cuando cambia el estado (lo que en un local real mandan el CRM y el bot por WhatsApp)
// ---------------------------------------------------------------------------------------------------------------------------------
export interface AvisoEstado { estado: string; texto: string | null }

/** Estados de pedido que avisan en la demo (todos menos «nuevo», que ya se confirmó en el chat). */
const AVISAN_PEDIDO: EstadoPedido[] = ['aceptado', 'preparando', 'listo', 'en_camino', 'entregado', 'cancelado']

/** Aviso genérico de reserva: el CRM manda los datos y el bot arma el texto, así que cada local lo redacta a su manera; este es uno neutro. */
function textoReserva(tolerancia: number | null, r: { numero: number; estado: string; cliente_nombre: string | null; fecha: string | null; hora: string | null; cantidad_personas: number | null; ubicacion: string | null; motivo_cancelacion: string | null }): string | null {
  const pila = (r.cliente_nombre ?? '').trim().split(/\s+/)[0]
  const nombre = pila ? pila.charAt(0).toUpperCase() + pila.slice(1).toLowerCase() : ''
  if (r.estado === 'confirmada') {
    return [`✅ ¡Hola${nombre ? `, ${nombre}` : ''}! Tu reserva #${r.numero} está *confirmada*.`, '', ...(r.fecha ? [`📅 ${fechaLarga(r.fecha)}`] : []), ...(r.hora ? [`🕘 ${r.hora.slice(0, 5)} hs`] : []), ...(r.cantidad_personas ? [`👥 ${r.cantidad_personas} personas`] : []), ...(r.ubicacion ? [`📍 ${r.ubicacion}`] : []), ...(tolerancia ? ['', `⏳ La tolerancia es de ${tolerancia} minutos.`] : []), '', '¡Te esperamos!'].join('\n')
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
export async function avisosDeEstado(seguir: { reserva?: number | null; pedido?: number | null; consulta?: string | null }): Promise<{ reserva?: AvisoEstado; pedido?: AvisoEstado; consulta?: AvisoEstado }> {
  const x = await negocioDemo()
  if (!x) return {}
  const admin = createAdminClient()
  const salida: { reserva?: AvisoEstado; pedido?: AvisoEstado; consulta?: AvisoEstado } = {}
  if (seguir.reserva) {
    const { data: r } = await admin.from('reservas').select('numero, estado, cliente_nombre, fecha, hora, cantidad_personas, ubicacion, motivo_cancelacion').eq('negocio_id', x.demo.id).eq('numero', seguir.reserva).is('eliminado_en', null).maybeSingle()
    if (r) salida.reserva = { estado: r.estado as string, texto: textoReserva(await toleranciaDemo(x.demo.id), r as Parameters<typeof textoReserva>[1]) }
  }
  if (seguir.consulta && /^[0-9a-f-]{36}$/i.test(seguir.consulta)) {
    const { data: c } = await admin.from('consultas_reclamos').select('estado, resolucion').eq('negocio_id', x.demo.id).eq('id', seguir.consulta).maybeSingle()
    if (c) salida.consulta = { estado: c.estado as string, texto: c.estado === 'resuelta' && c.resolucion ? `💬 *Respuesta del equipo*\n\n${c.resolucion}` : null }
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
