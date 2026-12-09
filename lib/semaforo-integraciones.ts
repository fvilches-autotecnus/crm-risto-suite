import 'server-only'
import { SLUG_DEMO } from '@/lib/demo'
import type { Contexto } from '@/lib/context'
import { createAdminClient } from '@/lib/supabase/server'
import { resolverModulos } from '@/lib/modulos'
import { webhookCliente, type WebhookCliente } from '@/lib/notify'
import { cuentasBC, type CuentaBC } from '@/lib/etiquetas'
import { CLAVES_FLUJO } from '@/lib/silencio'
import { labelEstado } from '@/lib/reservas'

/**
 * Semáforo de integraciones (solo superadmin): de un vistazo, qué tiene cargado cada negocio y qué le falta.
 * Es de solo lectura: no llama a BotConversa ni a n8n ni manda mensajes; mira lo que hay guardado y la actividad de los últimos 30 días.
 * Nunca devuelve URLs, secretos ni claves: solo textos ya armados (la salida viaja al navegador).
 */
export type Nivel = 'ok' | 'atencion' | 'falta' | 'na'
export interface Chequeo { clave: string; titulo: string; nivel: Nivel; texto: string; detalle: string[] }
export interface FilaSemaforo { id: string; nombre: string; slug: string; activo: boolean; nivel: Nivel; sedes: number; ultimaReserva: string | null; chequeos: Chequeo[] }

/** Cuál es el peor de varios niveles (falta > atención > ok > no aplica). */
const PESO: Record<Nivel, number> = { falta: 3, atencion: 2, ok: 1, na: 0 }
export const peor = (niveles: Nivel[]): Nivel => niveles.reduce<Nivel>((a, b) => (PESO[b] > PESO[a] ? b : a), 'na')

const DIAS_ACTIVIDAD = 30
const TOTAL_FLUJOS = CLAVES_FLUJO.length

export interface Entrada {
  whatsapp_nro: string | null
  reservasActivo: boolean
  web: { activo: boolean; modo_prueba: boolean; sin_whatsapp?: boolean } | null
  sedes: { id: string; nombre: string; whatsapp_nro: string | null }[]
  aviso: WebhookCliente
  bc: { negocio: CuentaBC | null; sedes: Record<string, CuentaBC> }
  solicitudes: { total: number; confirmadas: number }
  suscriptores: number
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/** Evalúa los cinco chequeos de un negocio. Es una función pura (sin base de datos) para poder probarla. */
export function evaluar(e: Entrada): Chequeo[] {
  const r: Chequeo[] = []
  const nombreSede = (id: string) => e.sedes.find((s) => s.id === id)?.nombre ?? 'Sede'

  // 1. Sitio de reservas
  {
    const detalle: string[] = []
    let nivel: Nivel, texto: string
    if (!e.reservasActivo) { nivel = 'na'; texto = 'El negocio no usa reservas' }
    else if (!e.web) { nivel = 'na'; texto = 'Sin sitio de reservas configurado' }
    else if (!e.web.activo) { nivel = 'atencion'; texto = 'Sitio apagado: la dirección da “no encontrado”' }
    else {
      // igual que el sitio: con sedes alcanza con que haya alguna; sin sedes, el WhatsApp del negocio tiene que ser un número
      const sinWhatsapp = e.sedes.length === 0 && !/\d{6,}/.test(e.whatsapp_nro ?? '') && !e.web.sin_whatsapp   // con «reservas sin WhatsApp» prendido el sitio funciona sin número
      if (sinWhatsapp) { nivel = 'falta'; texto = 'Falta el WhatsApp del negocio: sin él el sitio da “no encontrado”' }
      else if (e.web.modo_prueba) { nivel = 'atencion'; texto = 'Publicado en modo prueba (las reservas no se toman en serio)' }
      else { nivel = 'ok'; texto = 'Publicado' }
      // una sede sin número propio usa el del negocio; si tampoco hay, nadie puede confirmar sus solicitudes
      const hayDelNegocio = /\d{6,}/.test(e.whatsapp_nro ?? '')
      for (const s of e.sedes) if (!hayDelNegocio && !/\d{6,}/.test(s.whatsapp_nro ?? '')) detalle.push(`${s.nombre}: sin WhatsApp (ni propio ni del negocio)`)
      if (detalle.length && nivel === 'ok') { nivel = 'atencion'; texto = 'Publicado, pero hay sedes sin WhatsApp' }
    }
    r.push({ clave: 'sitio', titulo: 'Sitio de reservas', nivel, texto, detalle })
  }

  // 2. Aviso al cliente (webhook del negocio y de las sedes)
  {
    const a = e.aviso
    const sedesConUrl = Object.entries(a.sedes).filter(([, s]) => s.url)
    const detalle: string[] = []
    for (const [id, s] of sedesConUrl) detalle.push(`${nombreSede(id)}: webhook propio (${s.destino === 'botconversa' ? 'BotConversa' : 'n8n'})${s.destino === 'n8n' && !s.tieneSecreto ? ', sin secreto' : ''}`)
    const usaSitio = e.reservasActivo && !!e.web?.activo && !e.web.modo_prueba
    let nivel: Nivel, texto: string
    if (!a.url && sedesConUrl.length === 0) { nivel = usaSitio ? 'atencion' : 'na'; texto = usaSitio ? 'Sin webhook: el cliente no recibe aviso al confirmar o cancelar' : 'Sin webhook de aviso al cliente' }
    else if (a.url && !a.disponible) { nivel = 'falta'; texto = 'Hay URL pero n8n no tiene secreto: el aviso no sale' }
    else if (a.estados.length === 0) { nivel = 'atencion'; texto = 'Webhook cargado, pero sin ningún estado para avisar' }
    else { nivel = 'ok'; texto = `${a.destino === 'botconversa' ? 'BotConversa' : 'n8n'} · avisa: ${a.estados.map(labelEstado).join(', ').toLowerCase()}` }
    r.push({ clave: 'aviso', titulo: 'Aviso al cliente', nivel, texto, detalle })
  }

  // 3. BotConversa (clave de la API y flujos de silencio)
  {
    const cuentas: { nombre: string; c: CuentaBC }[] = []
    if (e.bc.negocio) cuentas.push({ nombre: 'Negocio', c: e.bc.negocio })
    for (const [id, c] of Object.entries(e.bc.sedes)) cuentas.push({ nombre: nombreSede(id), c })
    const activas = cuentas.filter((x) => x.c.activo)
    const detalle: string[] = []
    let nivel: Nivel, texto: string
    if (activas.length === 0) { nivel = 'na'; texto = 'No usa la API de BotConversa' }
    else {
      const niveles: Nivel[] = activas.map(({ nombre, c }) => {
        const n = Object.keys(c.flujos).length
        if (!c.tieneClave) { detalle.push(`${nombre}: activa pero sin clave de API`); return 'falta' }
        if (n < TOTAL_FLUJOS) { detalle.push(`${nombre}: ${n} de ${TOTAL_FLUJOS} flujos de silencio`); return 'atencion' }
        detalle.push(`${nombre}: clave y ${TOTAL_FLUJOS} flujos`); return 'ok'
      })
      nivel = peor(niveles)
      texto = nivel === 'falta' ? 'Cuenta activa sin clave de API' : nivel === 'atencion' ? 'Faltan flujos de silencio por configurar' : `${plural(activas.length, 'cuenta lista', 'cuentas listas')}: clave y flujos`
    }
    r.push({ clave: 'botconversa', titulo: 'BotConversa (API)', nivel, texto, detalle })
  }

  // 4. Solicitudes del sitio de reservas (últimos 30 días): que lleguen y que se confirmen por WhatsApp
  {
    const { total, confirmadas } = e.solicitudes
    const enServicio = e.reservasActivo && !!e.web?.activo && !e.web.modo_prueba
    let nivel: Nivel, texto: string
    if (!e.web) { nivel = 'na'; texto = 'Sin sitio de reservas' }
    else if (total === 0) { nivel = enServicio ? 'atencion' : 'na'; texto = enServicio ? `Sin solicitudes en ${DIAS_ACTIVIDAD} días` : `Sin solicitudes en ${DIAS_ACTIVIDAD} días (sitio en prueba o apagado)` }
    else if (confirmadas === 0) { nivel = 'falta'; texto = `${plural(total, 'solicitud', 'solicitudes')} y ninguna confirmada por WhatsApp: el flujo de BotConversa a n8n no está respondiendo` }
    else if (total >= 10 && confirmadas / total < 0.5) { nivel = 'atencion'; texto = `Solo ${confirmadas} de ${total} se confirmaron por WhatsApp (${DIAS_ACTIVIDAD} días)` }
    else { nivel = 'ok'; texto = `${confirmadas} de ${total} confirmadas por WhatsApp (${DIAS_ACTIVIDAD} días)` }
    r.push({ clave: 'solicitudes', titulo: 'Solicitudes web', nivel, texto, detalle: [] })
  }

  // 5. Clientes con código de suscriptor de BotConversa (el flujo de suscriptor llega al CRM)
  {
    const usaBC = [e.bc.negocio, ...Object.values(e.bc.sedes)].some((c) => c?.activo)
    let nivel: Nivel, texto: string
    if (!usaBC) { nivel = 'na'; texto = 'No usa BotConversa' }
    else if (e.suscriptores === 0) { nivel = 'atencion'; texto = 'Ningún cliente con código de suscriptor: el flujo que lo guarda no está llegando' }
    else { nivel = 'ok'; texto = `${plural(e.suscriptores, 'cliente', 'clientes')} con código de suscriptor` }
    r.push({ clave: 'suscriptores', titulo: 'Suscriptores', nivel, texto, detalle: [] })
  }
  return r
}

/** Una consulta de solo conteo (sin traer filas). */
async function contar(q: PromiseLike<{ count: number | null }>): Promise<number> { return (await q).count ?? 0 }

/** Arma el semáforo de todos los negocios. Solo para superadmin: si no lo es, no lee nada. */
export async function cargarSemaforo(ctx: Contexto): Promise<FilaSemaforo[]> {
  if (!ctx.esSuperadmin) return []
  const admin = createAdminClient()
  const desde = new Date(Date.now() - DIAS_ACTIVIDAD * 86_400_000).toISOString()
  const [{ data: negocios }, { data: webs }, { data: sedesDb }] = await Promise.all([
    admin.from('negocios').select('id, nombre, slug, activo, whatsapp_nro, modulos').neq('slug', SLUG_DEMO).order('nombre'),   // el negocio de la demo (/demo) no es un cliente
    admin.from('reservas_web_config').select('negocio_id, activo, modo_prueba, sin_whatsapp'),
    admin.from('sucursales').select('id, negocio_id, nombre, whatsapp_nro').eq('activa', true).order('orden').order('nombre'),
  ])

  const filas = await Promise.all((negocios ?? []).map(async (n): Promise<FilaSemaforo> => {
    const id = n.id as string
    const web = (webs ?? []).find((w) => w.negocio_id === id)
    const sedes = (sedesDb ?? []).filter((s) => s.negocio_id === id).map((s) => ({ id: s.id as string, nombre: s.nombre as string, whatsapp_nro: (s.whatsapp_nro as string | null) ?? null }))
    const [aviso, cuentas, total, confirmadas, suscriptores, ultima] = await Promise.all([
      webhookCliente(id),
      cuentasBC(id),
      contar(admin.from('reservas_web_solicitudes').select('id', { count: 'exact', head: true }).eq('negocio_id', id).gte('creado_en', desde)),
      contar(admin.from('reservas_web_solicitudes').select('id', { count: 'exact', head: true }).eq('negocio_id', id).gte('creado_en', desde).not('confirmada_en', 'is', null)),
      contar(admin.from('cliente_botconversa').select('id', { count: 'exact', head: true }).eq('negocio_id', id).not('suscriptor_id', 'is', null)),
      admin.from('reservas').select('creado_en').eq('negocio_id', id).is('eliminado_en', null).order('creado_en', { ascending: false }).limit(1).maybeSingle(),
    ])
    const modulos = resolverModulos(n.modulos as Record<string, unknown> | null)
    const chequeos = evaluar({
      whatsapp_nro: (n.whatsapp_nro as string | null) ?? null, reservasActivo: modulos.reservas,
      web: web ? { activo: web.activo === true, modo_prueba: web.modo_prueba === true, sin_whatsapp: web.sin_whatsapp === true } : null,
      sedes, aviso, bc: { negocio: cuentas.negocio, sedes: cuentas.sedes },
      solicitudes: { total, confirmadas }, suscriptores,
    })
    return { id, nombre: n.nombre as string, slug: n.slug as string, activo: n.activo === true, nivel: peor(chequeos.map((c) => c.nivel)), sedes: sedes.length, ultimaReserva: (ultima.data?.creado_en as string | undefined) ?? null, chequeos }
  }))

  // lo más urgente primero; los negocios inactivos al final
  return filas.sort((a, b) => Number(b.activo) - Number(a.activo) || PESO[b.nivel] - PESO[a.nivel] || a.nombre.localeCompare(b.nombre, 'es'))
}
