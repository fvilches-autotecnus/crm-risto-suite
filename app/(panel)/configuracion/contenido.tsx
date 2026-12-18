import Link from 'next/link'
import ConfigIndex, { type GrupoIndice } from '@/components/config-index'
import { REGLA_VACIA, reglaDe as reglaDeTipo } from '@/lib/tipos-disponibilidad'
import ConfigTiposSede from '@/components/config-tipos-sede'
import ConfigConfirmacionSede from '@/components/config-confirmacion-sede'
import ModulosSedesForm from '@/components/modulos-sedes-form'
import ReservasWebSede from '@/components/reservas-web-sede'
import SitiosWeb, { type SitioWebCfg } from '@/components/sitios-web'
import { GRUPOS_WEB, grupoPisado, paramsPisados } from '@/lib/config-sedes'
import { normalizarMarca } from '@/lib/marca'
import { aplicarSede } from '@/lib/modulos'
import GestionUsuarios from '@/components/usuarios-ui'
import { getContexto } from '@/lib/context'
import { webhookCliente } from '@/lib/notify'
import { configuracionWebhookPedidos } from '@/lib/notify-pedidos'
import { fechaCorta, hoyEn } from '@/lib/fechas'
import type { UsuarioUI } from '@/lib/roles'
import { AforoForm, AvisosForm, AvisosPedidosForm, BloqueoForm, BorrarBloqueo, FuncionesForm, ModulosForm, PausaAutoForm, ReglasPanel, SedesPanel, SesionesWahaForm, TicketReservasForm, UbicacionesPanel } from './forms'
import { sesionesATexto } from '@/lib/conexion'
import { leerTicketReservas } from '@/lib/ticket'
import { BotconversaForm, EtiquetasConfig, type EtiquetaConfig } from '@/components/etiquetas-ui'
import { cuentasBC, integracionBC } from '@/lib/etiquetas'
import { turnosGuardados } from '@/lib/turnos-web'
import { BotconversaSedesForm, FlujosSilencioForm } from '@/components/silencio-bot-ui'
import { leerPausaAuto } from '@/lib/pausas'
import ReservasWebConfig, { type ConfigReservasWeb, type SedeCfg } from '@/components/reservas-web-config'
import { labelTipo } from '@/lib/reservas'
import ConfigTiposReserva, { type FilaTipo } from '@/components/config-tipos-reserva'
import ConfigPromosReserva, { type TipoConPromos } from '@/components/config-promos-reserva'
import ConfigMenusGrupo from '@/components/config-menus-grupo'
import ConfigFuentes, { type FuenteGuardada } from '@/components/config-fuentes'
import ConfigRrpp from '@/components/config-rrpp'
import type { MenuGrupoEntrada } from '../promos-actions'
import ConfigCalendario, { type AmbitoApertura, type DiaExtraUI } from '@/components/config-calendario'
import ConfigConfirmacion from '@/components/config-confirmacion'
import { esResultado, type ReglaConfirmacion, type ResultadoConfirmacion } from '@/lib/confirmacion'
import { createAdminClient } from '@/lib/supabase/server'
import ConfigParametrosReservas from '@/components/config-parametros-reservas'
import { cargarConfigReservas, cargarTiposReserva } from '@/lib/config-reservas-servidor'
import type { ConfigReservas } from '@/lib/reservas-config'
import { sumarDias, fechaHoraCorta } from '@/lib/fechas'
import { cargarPorTurno } from '@/lib/turnos-servidor'
import { textoFranja } from '@/lib/turnos-web'
import ConfigRespuestaReserva from '@/components/config-respuesta-reserva'
import { leerReglas, type ReglaReserva } from '@/lib/respuesta-reserva'
import { CatalogosPedidos, PedidosEntregas, PedidosGeneral, PedidosHorarios, PedidosMedios } from '@/components/config-pedidos'
import { cargarConfigPedidos, cargarDescuentos } from '@/lib/pedidos-servidor'
import { PedidosDescuentos } from '@/components/config-descuentos'
import type { DescuentoPedido } from '@/lib/descuentos'
import { CONFIG_PEDIDOS_POR_DEFECTO } from '@/lib/pedidos'

const ROL: Record<string, string> = { owner: 'Dueño', admin: 'Administrador', encargado: 'Encargado', staff: 'Staff', solo_lectura: 'Solo lectura' }

function Seccion({ id, titulo, texto, i, children, borde }: { id: string; titulo: React.ReactNode; texto?: string; i: number; children: React.ReactNode; borde?: string }) {
  return (
    <section id={id} className={'reveal card scroll-mt-32 p-5 ' + (borde ?? '')} style={{ ['--i' as string]: i }}>
      <h2 className="card-title">{titulo}</h2>
      {texto && <p className="mt-1 text-sm text-rs-muted">{texto}</p>}
      {children}
    </section>
  )
}

/** Encabezado de un grupo de secciones (Reservas, Sitio de reservas…). */
const Grupo = ({ id, titulo, texto }: { id: string; titulo: string; texto?: string }) => (
  <header id={id} className="scroll-mt-32 border-b border-rs-border pb-2 pt-4 first:pt-0">
    <h2 className="text-lg font-bold">{titulo}</h2>
    {texto && <p className="text-sm text-rs-muted">{texto}</p>}
  </header>
)

/** `solo`: ids de las secciones a mostrar (la guía de instalación muestra una por pantalla, sin índice ni encabezados). `base`: ruta a la que vuelven los links del ámbito. */
export async function Configuracion({ searchParams, solo }: { searchParams: Promise<{ ambito?: string }>; solo?: string[] }) {
  const ctx = await getContexto()
  const sp = await searchParams
  // Un usuario con acceso a algunas sedes solo ve y cambia esas: no sabe de las demás ni de la configuración de todo el negocio.
  const restringido = !ctx.sinRestriccionSede
  const sedesAmbito = ctx.sedesGestion.filter((x) => x.activa)
  // Ámbito: todo el negocio o una sede (?ambito=<id de la sede>). En una sede, lo que ella no cambia se hereda del negocio.
  const sedeAmb = ctx.puedeAdministrar
    ? (sp.ambito ? ctx.sedesGestion.find((x) => x.id === sp.ambito) ?? null : null) ?? (restringido ? sedesAmbito[0] ?? null : null)
    : null
  const esSede = !!sedeAmb
  const esSuper = ctx.esSuperadmin
  const mods = sedeAmb ? aplicarSede(ctx.modulosNegocio, ctx.configSedes[sedeAmb.id]?.modulos) : ctx.modulosNegocio
  const ovSede = sedeAmb ? ctx.configSedes[sedeAmb.id] : undefined
  // las consultas propias de esta pantalla se lanzan juntas con las demás (cada una es un viaje a la base)
  const pWebhook = esSuper ? webhookCliente(ctx.negocio.id) : Promise.resolve(null)
  const pWebhookPedidos = esSuper && ctx.modulosNegocio.pedidos ? configuracionWebhookPedidos(ctx.negocio.id) : Promise.resolve(null)
  const pBc = integracionBC(ctx.negocio.id)
  const pCuentasBC = esSuper && !esSede ? cuentasBC(ctx.negocio.id) : Promise.resolve({ negocio: { activo: false, tieneClave: false, flujos: {} }, sedes: {} } as Awaited<ReturnType<typeof cuentasBC>>)
  const pEtiquetas = ctx.puedeAdministrar && !restringido ? ctx.supabase.from('etiquetas').select('id, nombre, bc_tag_id, cliente_etiquetas(count)').eq('negocio_id', ctx.negocio.id).order('nombre') : Promise.resolve({ data: [] })
  const { supabase, negocio, sede } = ctx
  const hoy = hoyEn(negocio.zona_horaria)
  const conSedes = ctx.sedesGestion.length > 0
  const porTurno = await cargarPorTurno(supabase, negocio.id)

  let bq = supabase.from('fechas_bloqueadas_reservas').select('id, fecha, fecha_hasta, sin_fin, hora_desde, hora_hasta, motivo, mostrar_motivo, sucursal_id, ubicaciones').eq('negocio_id', negocio.id)
    // vigentes: los de un día de hoy en adelante, los que todavía no terminaron y los que no tienen fin
    .or(`fecha.gte.${hoy},sin_fin.eq.true,fecha_hasta.gte.${hoy}`)
  const sedeVista = sedeAmb ?? sede
  if (sedeVista) bq = bq.or(`sucursal_id.is.null,sucursal_id.eq.${sedeVista.id}`)
  const nombresSede = Object.fromEntries(ctx.sedesGestion.map((x) => [x.id, x.nombre]))

  const [{ data: bloqueos }, { data: ubicaciones }, { data: reglas }, { data: miembros }] = await Promise.all([
    bq.order('fecha'),
    supabase.from('ubicaciones').select('id, nombre, sucursal_id').eq('negocio_id', negocio.id).eq('activo', true).order('orden').order('nombre'),
    ctx.puedeAdministrar ? supabase.from('aforos').select('id, sucursal_id, ubicacion, hora_desde, hora_hasta, maximo, dias_semana, fecha_desde, fecha_hasta, incluye_hasta').eq('negocio_id', negocio.id).order('creado_en') : Promise.resolve({ data: [] }),
    ctx.puedeAdministrar && !restringido
      ? supabase.from('membresias').select('user_id, rol, activo, sucursal_ids, perfiles(id, usuario, nombre, activo, es_superadmin)').eq('negocio_id', negocio.id)
      : Promise.resolve({ data: null }),
  ])

  const [webhook, webhookPedidos, bc, { data: etiquetasDb }, cuentasBotconversa] = await Promise.all([pWebhook, pWebhookPedidos, pBc, pEtiquetas, pCuentasBC])
  // Pedidos: ajustes del negocio entero (no de una sede), para dueños, administradores y encargados con acceso a todas las sedes
  const veAjustesPedidos = mods.pedidos && (ctx.puedeAdministrar || ctx.rol === 'encargado') && !restringido && !esSede
  const cfgPedidos = veAjustesPedidos ? (await cargarConfigPedidos(supabase, negocio.id)).config : CONFIG_PEDIDOS_POR_DEFECTO
  // Descuentos de pedidos: las reglas y lo que hace falta para armarlas (categorías y productos de la carta)
  let descuentos: DescuentoPedido[] = [], catDescuentos: { id: string; nombre: string }[] = [], prodDescuentos: { id: string; nombre: string; categoria_id: string }[] = [], monedaCarta = '$'
  if (veAjustesPedidos) {
    const [d, { data: cs }, { data: ps }, { data: cc }] = await Promise.all([
      cargarDescuentos(supabase, negocio.id),
      supabase.from('carta_categorias').select('id, nombre').eq('negocio_id', negocio.id).order('orden').order('creado_en'),
      supabase.from('carta_productos').select('id, nombre, categoria_id').eq('negocio_id', negocio.id).order('orden').order('creado_en').limit(5000),
      supabase.from('carta_config').select('moneda').eq('negocio_id', negocio.id).maybeSingle(),
    ])
    descuentos = d; catDescuentos = (cs ?? []) as typeof catDescuentos; prodDescuentos = (ps ?? []) as typeof prodDescuentos; monedaCarta = (cc?.moneda as string | undefined) ?? '$'
  }
  // Sitio público de reservas: su configuración, los tipos de reserva que ya existen y los horarios que más se usan
  let webCfg: ConfigReservasWeb | null = null
  let webTipos: { value: string; label: string }[] = []
  let webHorarios: string[] = []
  let filasTipos: FilaTipo[] = []
  let nombresTurnosNegocio: string[] = [], nombresTurnosSede: string[] = []
  let promosTipos: TipoConPromos[] = []
  let menusGrupo: MenuGrupoEntrada[] = []
  let sedesWeb: SedeCfg[] = []
  let sitiosAgrupados: SitioWebCfg[] = []
  let ambitos: AmbitoApertura[] = []
  let diasExtra: DiaExtraUI[] = []
  let confDefecto: ResultadoConfirmacion = 'nueva'
  let confReglas: ReglaConfirmacion[] = []
  let cfgRes: ConfigReservas | null = null
  if (mods.reservas && ctx.puedeAdministrar) {
    const [{ data: c }, { data: ts }, { data: hs }] = await Promise.all([
      supabase.from('reservas_web_config').select('activo, elegir_mesa, sin_whatsapp, tipos, horarios, dias_adelante, horas_anticipacion, personas_min, personas_max, personas_sin_reserva, mensaje, modo_prueba, titulo, subtitulo, texto_whatsapp, validez_horas, max_mesas, cualquier_ubicacion, ubicacion_automatica, texto_cualquier_ubicacion, pedir_cumple, horarios_dias, turnos, escasez_modo, escasez_umbral, escasez_texto, marca, tolerancia_min, menu_grupo_desde, menu_grupo_nota, menu_grupo_obligatorio_desde, menu_grupo_recomendacion, menu_grupo_carta').eq('negocio_id', negocio.id).maybeSingle(),
      supabase.from('reservas').select('tipo_reserva').eq('negocio_id', negocio.id).limit(10000),
      supabase.from('reservas').select('hora').eq('negocio_id', negocio.id).is('eliminado_en', null).gte('fecha', sumarDias(hoy, -120)).lte('fecha', hoy).not('hora', 'is', null).limit(10000),
    ])
    webCfg = { activo: false, elegir_mesa: true, sin_whatsapp: false, tipos: [], horarios: [], dias_adelante: 60, horas_anticipacion: 2, personas_min: 1, personas_max: 12, mensaje: null, modo_prueba: true, titulo: null, subtitulo: null, texto_whatsapp: null, validez_horas: 48, max_mesas: 6, cualquier_ubicacion: true, ubicacion_automatica: false, texto_cualquier_ubicacion: null, pedir_cumple: true, ...(c ?? {}), turnos: turnosGuardados(c?.turnos) } as ConfigReservasWeb
    // catálogo de tipos de reserva (el que configura el dueño) + los que el bot creó y todavía no tienen nombre
    const [catalogo, cr, { data: apert }, { data: extras }, { data: negEstado }, { data: reglasConf }] = await Promise.all([
      cargarTiposReserva(ctx, null), cargarConfigReservas(ctx, sedeAmb?.id ?? null),
      supabase.from('reservas_dias_apertura').select('sucursal_id, dias_semana').eq('negocio_id', negocio.id),
      supabase.from('reservas_dias_extra').select('id, fecha, motivo, sucursal_id').eq('negocio_id', negocio.id).gte('fecha', sumarDias(hoy, -30)).order('fecha'),
      createAdminClient().from('negocios').select('reserva_estado_inicial').eq('id', negocio.id).maybeSingle(),
      supabase.from('reservas_confirmacion_reglas').select('id, activo, sucursal_id, tipo_reserva, fecha_desde, fecha_hasta, dias_semana, personas_min, personas_max, resultado, nota').eq('negocio_id', negocio.id).order('orden').order('creado_en'),
    ])
    confDefecto = esResultado(negEstado?.reserva_estado_inicial) ? negEstado.reserva_estado_inicial : 'nueva'
    confReglas = (reglasConf ?? []).map((g) => ({ uid: g.id as string, activo: g.activo as boolean, sucursal_id: g.sucursal_id as string | null, tipo_reserva: g.tipo_reserva as string | null, fecha_desde: g.fecha_desde as string | null, fecha_hasta: g.fecha_hasta as string | null, dias_semana: ((g.dias_semana as number[] | null) ?? []).map(Number), personas_min: g.personas_min as number | null, personas_max: g.personas_max as number | null, resultado: g.resultado as ResultadoConfirmacion, nota: (g.nota as string | null) ?? '' }))
    const reglaDe = (sid: string | null) => ((apert ?? []).find((a) => (a.sucursal_id as string | null) === sid)?.dias_semana as number[] | undefined) ?? null
    ambitos = [{ id: null, nombre: conSedes ? 'Todo el negocio' : negocio.nombre, dias: reglaDe(null) }, ...sedesAmbito.map((x) => ({ id: x.id, nombre: x.nombre, dias: reglaDe(x.id) }))]
    diasExtra = (extras ?? []) as DiaExtraUI[]
    if (sedeAmb) { ambitos = ambitos.filter((a) => a.id === sedeAmb.id); diasExtra = diasExtra.filter((d) => !d.sucursal_id || d.sucursal_id === sedeAmb.id) }
    cfgRes = cr
    // sedes: las activas con lo que tiene cada una (WhatsApp, ajustes propios del sitio y si tiene plano de mesas)
    const sedesActivas = sedesAmbito
    if (sedesActivas.length) {
      const [{ data: ajustes }, { data: salonesW }, { data: mesasW }] = await Promise.all([
        supabase.from('reservas_web_sedes').select('sucursal_id, activo, horarios, horarios_dias, turnos, elegir_mesa, mensaje, sin_whatsapp').eq('negocio_id', negocio.id),
        supabase.from('salones').select('id, sucursal_id').eq('negocio_id', negocio.id).eq('activo', true),
        supabase.from('mesas').select('salon_id').eq('negocio_id', negocio.id).eq('tipo', 'mesa').eq('activa', true),
      ])
      const conMesas = new Set((mesasW ?? []).map((m) => m.salon_id as string))
      if (esSuper && !sedeAmb && sedesActivas.length >= 2) {
        const { data: sw } = await supabase.from('sitios_web').select('id, alias, nombre, titulo, subtitulo, sedes, marca, activo').eq('negocio_id', negocio.id).order('creado_en')
        sitiosAgrupados = (sw ?? []).map((w) => ({ id: w.id as string, alias: w.alias as string, nombre: w.nombre as string, titulo: (w.titulo as string | null) ?? null, subtitulo: (w.subtitulo as string | null) ?? null, sedes: (w.sedes as string[]) ?? [], marca: normalizarMarca(w.marca), activo: w.activo as boolean }))
      }
      sedesWeb = sedesActivas.map((x) => {
        const a = (ajustes ?? []).find((j) => j.sucursal_id === x.id)
        const propio = !!(x.whatsapp_nro ?? '').replace(/\D/g, '')
        return {
          id: x.id, nombre: x.nombre, whatsapp: ((x.whatsapp_nro ?? '') || (negocio.whatsapp_nro ?? '')).replace(/\D/g, ''), propio,
          activo: a?.activo ?? true, horarios: ((a?.horarios as string[] | null) ?? []).map((h) => String(h).slice(0, 5)), elegir_mesa: (a?.elegir_mesa as boolean | null) ?? null, mensaje: (a?.mensaje as string | null) ?? null, horarios_dias: (a?.horarios_dias as Record<string, string[]> | null) ?? {}, turnos: turnosGuardados(a?.turnos), alias_web: x.alias_web ?? null, sin_whatsapp: a?.sin_whatsapp === true,
          tiene_plano: (salonesW ?? []).some((sl) => (!sl.sucursal_id || sl.sucursal_id === x.id) && conMesas.has(sl.id as string)),
        }
      })
    }
    const usos: Record<string, number> = {}
    for (const t of ts ?? []) { const k = t.tipo_reserva as string; if (k) usos[k] = (usos[k] ?? 0) + 1 }
    filasTipos = [
      ...catalogo.map((t) => ({ clave: t.clave, etiqueta: t.etiqueta, activo: t.activo, usos: usos[t.clave] ?? 0, ...reglaDeTipo(t) })),
      ...Object.keys(usos).filter((k) => !catalogo.some((t) => t.clave === k)).sort().map((k) => ({ clave: k, etiqueta: labelTipo(k), activo: true, usos: usos[k], sinConfigurar: true, ...REGLA_VACIA })),
    ]
    // nombres de los turnos del sitio, para elegir en cuáles se ofrece cada tipo (la sede usa los suyos si tiene y, si no, los del negocio)
    nombresTurnosNegocio = [...new Map((webCfg.turnos ?? []).map((t) => [t.nombre.toLowerCase(), t.nombre])).values()]   // sin repetir (puede haber turnos con el mismo nombre en períodos distintos)
    const turnosSede = sedeAmb ? sedesWeb.find((x) => x.id === sedeAmb.id)?.turnos ?? [] : []
    nombresTurnosSede = turnosSede.length > 0 ? [...new Map(turnosSede.map((t) => [t.nombre.toLowerCase(), t.nombre])).values()] : nombresTurnosNegocio
    webTipos = filasTipos.filter((t) => t.activo).map((t) => ({ value: t.clave, label: t.etiqueta }))
    // promos de cada tipo (solo con el módulo "Promos de reservas" y en la configuración del negocio entero)
    if (ctx.modulosActivos.promos && !sedeAmb) {
      const [{ data: descs }, { data: ops }, { data: precios }] = await Promise.all([
        supabase.from('reserva_tipos').select('clave, descripcion').eq('negocio_id', negocio.id),
        supabase.from('reserva_tipo_opciones').select('id, tipo_clave, nombre, descripcion, precio, modo_precio, activa').eq('negocio_id', negocio.id).order('orden'),
        supabase.from('reserva_opcion_precios').select('opcion_id, fecha_desde, fecha_hasta, precio, precio_tachado, motivo').eq('negocio_id', negocio.id).order('fecha_desde'),
      ])
      promosTipos = catalogo.map((t) => ({
        clave: t.clave, etiqueta: t.etiqueta, descripcion: ((descs ?? []).find((d) => d.clave === t.clave)?.descripcion as string | null) ?? '',
        promos: (ops ?? []).filter((o) => o.tipo_clave === t.clave).map((o) => ({ id: o.id as string, nombre: o.nombre as string, descripcion: (o.descripcion as string | null) ?? '', precio: o.precio === null ? '' : String(Number(o.precio)).replace('.', ','), modo_precio: o.modo_precio as 'persona' | 'reserva', activa: o.activa as boolean,
          especiales: (precios ?? []).filter((x) => x.opcion_id === o.id).map((x) => ({ desde: x.fecha_desde as string, hasta: x.fecha_hasta as string, precio: String(Number(x.precio)).replace('.', ','), tachado: x.precio_tachado === null ? '' : String(Number(x.precio_tachado)).replace('.', ','), motivo: (x.motivo as string | null) ?? '' })) })),
      }))
    }
    // menús para grupos (valen para todo el negocio; no dependen del módulo de promos)
    if (!sedeAmb) {
      const { data: mg } = await supabase.from('reserva_menus_grupo').select('id, nombre, descripcion, precio, modo_precio, activa, turnos').eq('negocio_id', negocio.id).order('orden')
      menusGrupo = (mg ?? []).map((m) => ({ id: m.id as string, nombre: m.nombre as string, descripcion: (m.descripcion as string | null) ?? '', precio: m.precio === null ? '' : String(Number(m.precio)).replace('.', ','), modo_precio: m.modo_precio as 'persona' | 'reserva', activa: m.activa as boolean, turnos: (m.turnos as string[] | null) ?? [] }))
    }
    const cuenta: Record<string, number> = {}
    for (const h of hs ?? []) { const k = String(h.hora).slice(0, 5); cuenta[k] = (cuenta[k] ?? 0) + 1 }
    webHorarios = Object.entries(cuenta).filter(([, c]) => c >= 5).map(([k]) => k).sort()
  }
  // qué contesta el bot al pedir reserva: solo en los negocios cuyo bot lo lee
  const usaRespuestaBot = mods.reservas && ctx.puedeAdministrar && !esSede && !restringido && (negocio.modulos as Record<string, unknown> | null)?.respuesta_reserva_bot === true
  let reglasBot: ReglaReserva[] = []
  if (usaRespuestaBot) {
    const { data: rb } = await supabase.from('reservas_web_config').select('bot_reserva_reglas').eq('negocio_id', negocio.id).maybeSingle()
    reglasBot = leerReglas(rb?.bot_reserva_reglas)
  }
  const etiquetas: EtiquetaConfig[] = ((etiquetasDb ?? []) as unknown as { id: string; nombre: string; bc_tag_id: number | null; cliente_etiquetas: { count: number }[] }[]).map((e) => ({ id: e.id, nombre: e.nombre, total: e.cliente_etiquetas?.[0]?.count ?? 0, vinculada: !!e.bc_tag_id }))
  const usuarios: UsuarioUI[] = ((miembros ?? []) as any[]).filter((m) => m.perfiles).map((m) => ({
    id: m.perfiles.id, usuario: m.perfiles.usuario, nombre: m.perfiles.nombre, activo: m.perfiles.activo, es_superadmin: m.perfiles.es_superadmin,
    membresias: [{ negocio_id: negocio.id, negocio_nombre: negocio.nombre, rol: m.rol, activo: m.activo, sucursal_ids: m.sucursal_ids ?? [] }],
  }))

  const puedeBloquear = ctx.puedeAdministrar || ctx.rol === 'encargado'
  const sedesAsignables = ctx.sedes.map((x) => ({ id: x.id, nombre: x.nombre }))
  const nombresUbicacion = [...new Set((ubicaciones ?? []).map((u) => u.nombre))]
  const muestraSedes = ctx.puedeAdministrar && !restringido && (conSedes || esSuper)

  // ¿qué secciones hay? (lo que el usuario puede cambiar y lo que el negocio usa)
  const listaRrpp = mods.rrpp ? (((await ctx.supabase.from('rrpp').select('id, nombre, por_defecto').eq('negocio_id', negocio.id).order('nombre')).data ?? []) as { id: string; nombre: string; por_defecto: boolean }[]) : []
  // usuarios del negocio con su RRPP (quien administra y no es miembro, como el superadmin, también se puede vincular)
  const vinculos = mods.rrpp ? new Map((((await ctx.supabase.from('rrpp_usuarios').select('user_id, rrpp_id').eq('negocio_id', negocio.id)).data ?? []) as { user_id: string; rrpp_id: string }[]).map((v) => [v.user_id, v.rrpp_id])) : new Map<string, string>()
  const usuariosRrpp = [...usuarios.filter((u) => u.activo && u.membresias[0]?.activo !== false).map((u) => ({ id: u.id, nombre: u.nombre || u.usuario })), ...(usuarios.some((u) => u.id === ctx.userId) ? [] : [{ id: ctx.userId, nombre: `${ctx.nombreUsuario} (vos)` }])]
    .map((u) => ({ ...u, rrppId: vinculos.get(u.id) ?? '' })).sort((a, b) => a.nombre.localeCompare(b.nombre))
  const listaFuentes = webCfg && !esSede && !restringido ? (((await ctx.supabase.from('reserva_fuentes').select('id, nombre, codigo').eq('negocio_id', negocio.id).order('creado_en')).data ?? []) as FuenteGuardada[]) : []
  const hayTodo = {
    fuentes: !!webCfg && ctx.puedeAdministrar && !esSede && !restringido,
    negocio: !esSede && !restringido,
    ticket: mods.reservas && ctx.puedeAdministrar && !esSede && !restringido,
    sedes: muestraSedes && !esSede,
    aforo: mods.reservas, calendario: !!cfgRes, bloqueos: mods.reservas, ubicaciones: mods.reservas && ctx.puedeAdministrar,
    tipos: !!cfgRes, confirmacion: !!cfgRes, parametros: !!cfgRes, web: !!webCfg, botReserva: usaRespuestaBot, pedidos: veAjustesPedidos,
    etiquetas: ctx.puedeAdministrar && !esSede && !restringido,
    usuarios: ctx.puedeAdministrar && !esSede && !restringido,
    rrpp: mods.rrpp && ctx.puedeAdministrar && !esSede && !restringido,
    funciones: esSuper && !esSede, pausas: esSuper && ctx.tieneApagadoBot && !esSede,
  }
  const hay = solo ? Object.fromEntries(Object.entries(hayTodo).map(([k, v]) => [k, v && solo.includes(k === 'web' ? 'reservas-web' : k === 'botReserva' ? 'bot-reserva' : k)])) as typeof hayTodo : hayTodo
  const grupos: (GrupoIndice & { id: string; texto?: string })[] = [
    { id: 'g-general', titulo: 'General', texto: 'Los datos del negocio y sus sedes.', items: [...(hay.negocio ? [{ id: 'negocio', label: 'Negocio' }] : []), ...(hay.ticket ? [{ id: 'ticket', label: 'Ticket promedio' }] : []), ...(hay.sedes ? [{ id: 'sedes', label: 'Sedes' }] : [])] },
    { id: 'g-reservas', titulo: 'Reservas', texto: 'Cuándo se puede reservar y cuántos entran.', items: [
      ...(hay.calendario ? [{ id: 'calendario', label: 'Días de apertura' }] : []), ...(hay.aforo ? [{ id: 'aforo', label: 'Aforo' }] : []), ...(hay.bloqueos ? [{ id: 'bloqueos', label: 'Fechas bloqueadas' }] : []),
      ...(hay.ubicaciones ? [{ id: 'ubicaciones', label: 'Ubicaciones' }] : []), ...(hay.tipos ? [{ id: 'tipos', label: 'Tipos de reserva' }] : []),
      ...(hay.confirmacion ? [{ id: 'confirmacion', label: 'Confirmación' }] : []), ...(hay.parametros ? [{ id: 'parametros', label: 'Parámetros' }] : []),
    ] },
    { id: 'g-web', titulo: 'Sitio de reservas', texto: 'La página donde tus clientes reservan solos.', items: [...(hay.web ? [{ id: 'reservas-web', label: 'Sitio de reservas' }] : []), ...(hay.fuentes ? [{ id: 'fuentes', label: 'Enlaces por origen' }] : []), ...(hay.botReserva ? [{ id: 'bot-reserva', label: 'Bot: reservas para hoy' }] : [])] },
    { id: 'g-pedidos', titulo: 'Pedidos', texto: 'Cuándo y cómo se reciben los pedidos de la carta y del bot.', items: hay.pedidos ? [{ id: 'pedidos-general', label: 'Recepción' }, { id: 'pedidos-entregas', label: 'Formas de entrega' }, { id: 'pedidos-horarios', label: 'Horarios de pedidos' }, { id: 'pedidos-pagos', label: 'Medios de pago' }, { id: 'pedidos-descuentos', label: 'Descuentos' }] : [] },
    { id: 'g-clientes', titulo: 'Clientes', texto: 'Cómo clasificás a tus clientes.', items: hay.etiquetas ? [{ id: 'etiquetas', label: 'Etiquetas' }] : [] },
    { id: 'g-equipo', titulo: 'Equipo', texto: 'Quién entra al sistema y con qué permisos.', items: [...(hay.usuarios ? [{ id: 'usuarios', label: 'Usuarios' }] : []), ...(hay.rrpp ? [{ id: 'rrpp', label: 'RRPP' }] : [])] },
    { id: 'g-tecnico', titulo: 'Técnico', texto: 'Conexiones y módulos del negocio.', items: [...(hay.funciones ? [{ id: 'funciones', label: 'Funciones y módulos' }] : []), ...(hay.pausas ? [{ id: 'pausas', label: 'Pausa de chats' }] : [])] },
  ].filter((g) => g.items.length > 0)
  const grupoDe = (id: string) => grupos.find((g) => g.id === id)

  let n = 0
  const enc = (id: string) => { const g = solo ? null : grupoDe(id); return g ? <Grupo id={g.id} titulo={g.titulo} texto={g.texto} /> : null }
  return (
    <div className={solo ? undefined : 'xl:grid xl:grid-cols-[210px_minmax(0,1fr)] xl:gap-8'}>
      {!solo && <aside><ConfigIndex grupos={grupos} modo="lateral" /></aside>}
      <div className="max-w-4xl space-y-5">
        {!solo && ctx.puedeAdministrar && conSedes && (restringido ? sedesAmbito.length > 0 : true) && (
          <nav aria-label="Qué estás configurando" className="card flex flex-wrap items-center gap-2 p-3 text-sm">
            <span className="font-semibold">Configurando:</span>
            {!restringido && <Link href="/configuracion" className={'btn btn-sm ' + (!esSede ? 'btn-primary' : '')}>Todo el negocio</Link>}
            {sedesAmbito.length > 1 || !restringido
              ? sedesAmbito.map((x) => <Link key={x.id} href={`/configuracion?ambito=${x.id}`} className={'btn btn-sm ' + (sedeAmb?.id === x.id ? 'btn-primary' : '')}>{x.nombre}</Link>)
              : <span className="btn btn-sm btn-primary cursor-default">{sedesAmbito[0].nombre}</span>}
            <span className="ml-auto text-xs text-rs-muted">{esSede ? (restringido ? 'Los cambios se aplican solos.' : `Lo que ${sedeAmb!.nombre} no cambie lo hereda del negocio.`) : 'Cada sede puede cambiar algunas cosas para ella sola.'}</span>
          </nav>
        )}
        {!solo && <ConfigIndex grupos={grupos} modo="chips" />}
        {!solo && esSuper && <div className="flex justify-end"><Link href="/instalacion" className="btn btn-sm">Instalación guiada</Link></div>}

        {enc('g-general')}
        {hay.negocio && <Seccion id="negocio" i={n++} titulo="Negocio">
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-rs-muted">Nombre</dt><dd className="mt-0.5 font-medium">{negocio.nombre}</dd></div>
            <div><dt className="text-xs text-rs-muted">WhatsApp</dt><dd className="mt-0.5 font-medium">{negocio.whatsapp_nro ?? '—'}</dd></div>
            <div><dt className="text-xs text-rs-muted">Horario</dt><dd className="mt-0.5 font-medium">Argentina (GMT-3)</dd></div>
            <div><dt className="text-xs text-rs-muted">Tu rol</dt><dd className="mt-0.5 font-medium">{ctx.rol === 'superadmin' ? 'Superadmin' : ROL[ctx.rol]}</dd></div>
          </dl>
        </Seccion>}

        {hay.ticket && <Seccion id="ticket" i={n++} titulo="Ticket promedio de las reservas" texto="Las reservas no tienen un monto (no hay POS). Cargá cuánto gasta en promedio cada persona (o cada reserva) y el Resumen del dueño lo usa para estimar facturación y el dinero de los clientes que dejaron de venir. Siempre se muestra como «estimado».">
          <TicketReservasForm ticket={leerTicketReservas(negocio.modulos)} puedeEditar={ctx.puedeAdministrar} />
        </Seccion>}

        {hay.sedes && (
          <Seccion id="sedes" i={n++} titulo="Sedes" texto='Cada sede tiene su aforo, sus fechas bloqueadas y su WhatsApp. Los usuarios pueden limitarse a una o más sedes desde "Usuarios".'>
            <div className="mt-3"><SedesPanel sedes={ctx.sedesGestion} puedeCrear={ctx.sinRestriccionSede} /></div>
          </Seccion>
        )}

        {enc('g-reservas')}
        {hay.calendario && <Seccion id="calendario" i={n++} titulo="Días de apertura" texto="Qué días de la semana abre el negocio (y cada sede) para reservas. Si no abre todos los días, el sitio de reservas y el bot solo ofrecen los días habituales; las semanas especiales se suman como días extra.">
          <div className="mt-3"><ConfigCalendario ambitos={ambitos} extras={diasExtra} sedes={sedesAmbito.map((x) => ({ id: x.id, nombre: x.nombre }))} hoy={hoy} puedeAdministrar={ctx.puedeAdministrar} /></div>
        </Seccion>}

        {hay.aforo && <Seccion id="aforo" i={n++} titulo="Aforo" texto="Se muestra en el dashboard, avisa al llegar al 90% y advierte al cargar una reserva que supera el cupo (las reservas que cargás a mano se guardan siempre; el tope solo frena las que hacen los clientes).">
          <h3 className="mt-4 text-sm font-semibold">{esSede ? `Total por día de ${sedeAmb!.nombre}` : conSedes ? 'Total por día del negocio' : 'Total por día'}</h3>
          <p className="text-xs text-rs-muted">Máximo de personas con reserva (nueva o confirmada) en un mismo día.{esSede ? (restringido ? ' Vacío: sin tope propio.' : ' Vacío: sin tope propio (rige el del negocio, si tiene).') : conSedes ? ' Lo usan las sedes que no tienen un total propio.' : ''}</p>
          <AforoForm aforo={esSede ? sedeAmb!.aforo_maximo_reservas : negocio.aforo_maximo_reservas} puedeEditar={ctx.puedeAdministrar} sedeId={sedeAmb?.id} />
          {ctx.puedeAdministrar && (
            <>
              <h3 className="mt-6 text-sm font-semibold">{porTurno ? 'Reglas por turno y ubicación' : 'Reglas por franja horaria y ubicación'}</h3>
              <p className="mb-2 text-xs text-rs-muted">Ej.: {porTurno ? '"INTERIOR en la cena, máximo 20 personas"' : '"INTERIOR de 20:00 a 23:00, máximo 20 personas"'}, o "viernes y sábado, máximo 120" y "lunes a jueves, máximo 60". Una reserva cuenta en todas las reglas que le corresponden, así que para tener un aforo distinto por día cargá una regla por grupo de días (y no una general que las pise).</p>
              <ReglasPanel porTurno={porTurno} reglas={((reglas ?? []) as any[]).filter((r) => !sedeAmb || !r.sucursal_id || r.sucursal_id === sedeAmb.id)} sedes={sedeAmb ? [{ id: sedeAmb.id, nombre: sedeAmb.nombre }] : sedesAsignables} nombresSede={nombresSede} ubicaciones={nombresUbicacion} puedeTodas={ctx.sinRestriccionSede && !sedeAmb} />
            </>
          )}
        </Seccion>}

        {hay.bloqueos && <Seccion id="bloqueos" i={n++} titulo="Fechas bloqueadas" texto={(porTurno ? 'Días, períodos o turnos' : 'Días, períodos o franjas horarias') + ' en los que no se aceptan reservas: todo el local o solo algunas ubicaciones. Un bloqueo puede no tener fecha de fin (por ejemplo, un sector en refacción) y se desbloquea cuando quieras.'}>
          {puedeBloquear && <BloqueoForm porTurno={porTurno} sedes={sedeAmb ? [{ id: sedeAmb.id, nombre: sedeAmb.nombre }] : sedesAsignables} puedeTodas={ctx.sinRestriccionSede && !sedeAmb} ubicaciones={(ubicaciones ?? []).filter((u) => !sedeAmb || !u.sucursal_id || u.sucursal_id === sedeAmb.id).map((u) => ({ nombre: u.nombre as string, sucursal_id: (u.sucursal_id as string | null) ?? null }))} />}
          <ul className="mt-4 divide-y divide-rs-border/60">
            {(bloqueos ?? []).length === 0 && <li className="py-3 text-sm text-rs-muted">No hay fechas bloqueadas próximas.</li>}
            {(bloqueos ?? []).map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span>
                  <span className="font-medium">{b.sin_fin ? `Desde ${fechaCorta(b.fecha)}, sin fecha de fin` : b.fecha_hasta ? `${fechaCorta(b.fecha)} al ${fechaCorta(b.fecha_hasta)}` : fechaCorta(b.fecha)}</span>
                  {(b.sin_fin || b.fecha_hasta) && b.fecha <= hoy && <span className="ml-2 rounded-full bg-rs-warn/15 px-2 py-0.5 text-[11px] font-semibold text-rs-warn">en curso</span>}
                  <span className="text-rs-muted">{b.hora_desde ? ` · ${textoFranja(porTurno, b.hora_desde, b.hora_hasta)}` : ' · todo el día'}{conSedes ? ` · ${b.sucursal_id ? nombresSede[b.sucursal_id] ?? '' : restringido ? 'todo el negocio' : 'todas las sedes'}` : ''}{b.ubicaciones?.length ? ` · solo ${b.ubicaciones.join(', ')}` : ''}{b.motivo ? ` · ${b.motivo}` : ''}</span>
                  {b.motivo && b.mostrar_motivo && <span className="ml-2 rounded-full bg-rs-raised px-2 py-0.5 text-[11px] text-rs-lime" title="Los clientes ven este motivo en el sitio de reservas">visible en el sitio</span>}
                </span>
                {puedeBloquear && (!restringido || b.sucursal_id) && <BorrarBloqueo id={b.id} />}
              </li>
            ))}
          </ul>
        </Seccion>}

        {hay.ubicaciones && (
          <Seccion id="ubicaciones" i={n++} titulo="Ubicaciones" texto="Zonas del local para elegir al cargar una reserva (ej. interior, exterior). También sirven para las reglas de aforo.">
            <div className="mt-3"><UbicacionesPanel ubicaciones={(ubicaciones ?? []).filter((u) => !sedeAmb || !u.sucursal_id || u.sucursal_id === sedeAmb.id)} sedes={sedeAmb ? [{ id: sedeAmb.id, nombre: sedeAmb.nombre }] : sedesAsignables} puedeTodas={ctx.sinRestriccionSede && !sedeAmb} /></div>
          </Seccion>
        )}

        {hay.tipos && (
          <Seccion id="tipos" i={n++} titulo="Tipos de reserva" texto="Los tipos que se ofrecen al cargar una reserva y en el sitio de reservas (Común, Cumpleaños, Cena show…). Cambiás el nombre, el orden y cuáles están activos.">
            <div className="mt-3">{sedeAmb ? <ConfigTiposSede key={sedeAmb.id} sedeId={sedeAmb.id} base={filasTipos.filter((t) => !t.sinConfigurar && (t.activo || t.usos === 0))}   /* los desactivados con reservas (historial) no se muestran por sede */ overrides={ovSede?.tipos ?? {}} hoy={hoy} turnos={nombresTurnosSede} /> : <ConfigTiposReserva inicial={filasTipos} hoy={hoy} turnos={nombresTurnosNegocio} />}</div>
            {!sedeAmb && promosTipos.length > 0 && <ConfigPromosReserva inicial={promosTipos} />}
            {!sedeAmb && <ConfigMenusGrupo desdeInicial={(webCfg as { menu_grupo_desde?: number | null } | null)?.menu_grupo_desde ?? null} obligatorioInicial={(webCfg as { menu_grupo_obligatorio_desde?: number | null } | null)?.menu_grupo_obligatorio_desde ?? null} recomendacionInicial={(webCfg as { menu_grupo_recomendacion?: string | null } | null)?.menu_grupo_recomendacion ?? ''} cartaInicial={(webCfg as { menu_grupo_carta?: boolean } | null)?.menu_grupo_carta === true} notaInicial={(webCfg as { menu_grupo_nota?: string | null } | null)?.menu_grupo_nota ?? ''} inicial={menusGrupo} turnos={[...new Map([...nombresTurnosNegocio, ...sedesWeb.flatMap((x) => (x.turnos ?? []).map((t) => t.nombre))].map((t) => [t.toLowerCase(), t])).values()]} />}
          </Seccion>
        )}

        {hay.confirmacion && (
          <Seccion id="confirmacion" i={n++} titulo="Confirmación de reservas" texto="Si las reservas que llegan por el sitio o el bot se confirman solas o en qué estado quedan hasta que un asesor las confirme, y las excepciones (por cantidad de personas, tipo de reserva, fechas o días).">
            <div className="mt-3">{sedeAmb ? <ConfigConfirmacionSede key={sedeAmb.id} sedeId={sedeAmb.id} nombreSede={sedeAmb.nombre} defectoNegocio={confDefecto} valor={ovSede?.estado_inicial ?? null} reglas={confReglas.filter((r) => r.sucursal_id === sedeAmb.id)} tipos={filasTipos.map((t) => ({ value: t.clave, label: t.etiqueta }))} /> : <ConfigConfirmacion defectoInicial={confDefecto} inicial={confReglas} sedes={sedesAmbito.map((x) => ({ id: x.id, nombre: x.nombre }))} tipos={filasTipos.map((t) => ({ value: t.clave, label: t.etiqueta }))} hoy={hoy} />}</div>
          </Seccion>
        )}

        {hay.parametros && (
          <Seccion id="parametros" i={n++} titulo="Parámetros de reservas" texto="Cuándo avisar que el aforo se llena, los turnos del plano y qué reservas ocupan una mesa en el sitio.">
            <div className="mt-3"><ConfigParametrosReservas key={sedeAmb?.id ?? 'negocio'} config={cfgRes!} usaMesas={mods.mesas} sede={sedeAmb ? { id: sedeAmb.id, pisado: paramsPisados(ovSede) } : undefined} /></div>
          </Seccion>
        )}

        {enc('g-web')}
        {hay.web && (
          <Seccion id="reservas-web" i={n++} titulo="Sitio de reservas" texto="Una página pública para que los clientes reserven solos, eligiendo su mesa en el plano o dejando que un asesor la elija. Usa tus ubicaciones, aforo, fechas bloqueadas y planos de mesas.">
            <div className="mt-3">{sedeAmb && sedesWeb.find((x) => x.id === sedeAmb.id) ? <ReservasWebSede key={sedeAmb.id} sede={sedesWeb.find((x) => x.id === sedeAmb.id)!} config={{ ...webCfg!, ...(ovSede?.web ?? {}) } as ConfigReservasWeb} pisados={Object.fromEntries(GRUPOS_WEB.map((g) => [g.id, grupoPisado(ovSede, g.id)]))} slug={negocio.slug} tiposDisponibles={webTipos} tecnico={esSuper} /> : <ReservasWebConfig config={webCfg!} tieneWhatsapp={!!negocio.whatsapp_nro || sedesWeb.some((x) => !!x.whatsapp)} sedes={sedesWeb} slug={negocio.slug} tiposDisponibles={webTipos} horariosSugeridos={webHorarios} tecnico={esSuper} />}</div>
            {esSuper && !sedeAmb && sedesWeb.length >= 2 && <SitiosWeb sitios={sitiosAgrupados} sedes={sedesWeb.map((x) => ({ id: x.id, nombre: x.nombre }))} />}
          </Seccion>
        )}

        {hay.fuentes && (
          <Seccion id="fuentes" i={n++} titulo="Enlaces por origen" texto="Un enlace de reservas para cada lugar donde lo publicás, para saber de dónde vienen tus reservas.">
            <ConfigFuentes slug={negocio.slug} fuentes={listaFuentes} />
          </Seccion>
        )}

        {hay.botReserva && (
          <Seccion id="bot-reserva" i={n++} titulo="Bot: reservas para hoy" texto="Qué contesta el bot de WhatsApp cuando el cliente quiere reservar para hoy, según el día y la hora en que escribe.">
            <div className="mt-3"><ConfigRespuestaReserva inicial={reglasBot} hoy={hoy} ahora={fechaHoraCorta(new Date().toISOString(), negocio.zona_horaria).slice(-5)} /></div>
          </Seccion>
        )}

        {enc('g-pedidos')}
        {hay.pedidos && (
          <CatalogosPedidos entregas={cfgPedidos.entregas} medios={cfgPedidos.medios} horariosGenerales={cfgPedidos.horarios}>
            <Seccion id="pedidos-general" i={n++} titulo="Recepción de pedidos" texto="Si se reciben pedidos, el pedido mínimo, el tiempo estimado y qué se le avisa al cliente.">
              <PedidosGeneral config={cfgPedidos} />
            </Seccion>
            <Seccion id="pedidos-entregas" i={n++} titulo="Formas de entrega" texto="Cómo reciben el pedido tus clientes (retiro, delivery, en mesa…). Podés cambiar los nombres, ordenarlas, desactivarlas y agregar las tuyas; cada una tiene su costo de envío, tiempo, horarios y medios de pago.">
              <PedidosEntregas />
            </Seccion>
            <Seccion id="pedidos-horarios" i={n++} titulo="Horarios de pedidos" texto="En qué días y horas se toman pedidos, y los días en que no (feriados, vacaciones).">
              <PedidosHorarios config={cfgPedidos} />
            </Seccion>
            <Seccion id="pedidos-pagos" i={n++} titulo="Medios de pago" texto="Cómo pueden pagar tus clientes. Podés cambiar los nombres, ordenarlos, desactivarlos y agregar los tuyos (Mercado Pago, débito, un QR…).">
              <PedidosMedios />
            </Seccion>
            <Seccion id="pedidos-descuentos" i={n++} titulo="Descuentos" texto="Promos automáticas por categoría, producto, medio de pago, día de la semana o fecha, y cupones que el cliente escribe al pedir.">
              <PedidosDescuentos descuentos={descuentos} categorias={catDescuentos} productos={prodDescuentos} moneda={monedaCarta} />
            </Seccion>
          </CatalogosPedidos>
        )}

        {enc('g-clientes')}
        {hay.etiquetas && (
          <Seccion id="etiquetas" i={n++} titulo="Etiquetas de clientes" texto={bc.activo ? 'Las etiquetas vienen de BotConversa: al etiquetar un cliente también se aplica allá.' : 'Se usan para clasificar clientes y hacer seguimiento (por ejemplo, post visita).'}>
            <EtiquetasConfig etiquetas={etiquetas} puedeAdministrar={ctx.puedeAdministrar} esBotconversa={bc.activo} />
          </Seccion>
        )}

        {enc('g-equipo')}
        {hay.usuarios && (
          <section id="usuarios" className="reveal scroll-mt-32" style={{ ['--i' as string]: n++ }}>
            <h2 className="card-title mb-3">Usuarios del negocio</h2>
            <GestionUsuarios
              usuarios={usuarios}
              negocios={[{ id: negocio.id, nombre: negocio.nombre }]}
              sedesPorNegocio={{ [negocio.id]: sedesAsignables }} nombresSede={nombresSede}
              modo="negocio" negocioActual={negocio.id} esSuperadmin={ctx.esSuperadmin} miRol={ctx.rol} yoId={ctx.userId}
            />
          </section>
        )}

        {hay.rrpp && (
          <Seccion id="rrpp" i={n++} titulo="RRPP" texto="Las relaciones públicas que podés elegir al cargar o editar una reserva. Sacar a alguien de la lista no cambia las reservas que ya lo tienen.">
            <ConfigRrpp lista={listaRrpp} usuarios={usuariosRrpp} puedeEditar={ctx.puedeAdministrar} />
          </Seccion>
        )}

        {enc('g-tecnico')}
        {hay.funciones && (
          <Seccion id="funciones" i={n++} borde="border-rs-lime/30" titulo="Funciones y módulos del negocio">
            <FuncionesForm apagadoBot={ctx.tieneApagadoBot} />
            <SesionesWahaForm texto={sesionesATexto(ctx.sesionesWaha)} />
            <BotconversaForm activo={bc.activo} tieneClave={bc.tieneClave} />
            {(() => { const cb = cuentasBotconversa; return (
              <>
                {bc.activo && <FlujosSilencioForm flujos={cb.negocio.flujos} tieneClave={bc.tieneClave} />}
                <BotconversaSedesForm sedes={ctx.sedesTodas.filter((x) => x.activa).map((x) => ({ id: x.id, nombre: x.nombre, activo: !!cb.sedes[x.id]?.activo, tieneClave: !!cb.sedes[x.id]?.tieneClave, flujos: cb.sedes[x.id]?.flujos ?? {} }))} />
              </>
            ) })()}
            {webhook && (
              <AvisosForm
                config={webhook}
                sedes={ctx.sedesTodas.filter((x) => x.activa).map((x) => {
                  const w = webhook.sedes[x.id]
                  return { id: x.id, nombre: x.nombre, propio: !!w, destino: w?.destino ?? webhook.destino, url: w?.url ?? '', tieneSecreto: !!w?.tieneSecreto, estados: w?.estados ?? webhook.estados }
                })}
              />
            )}
            {webhookPedidos && <AvisosPedidosForm config={webhookPedidos} />}
            <ModulosForm modulos={ctx.modulosNegocio} />
            <ModulosSedesForm sedes={ctx.sedesTodas.filter((x) => x.activa).map((x) => ({ id: x.id, nombre: x.nombre }))} modulosNegocio={ctx.modulosNegocio} configSedes={ctx.configSedes} />
          </Seccion>
        )}

        {hay.pausas && (
          <Seccion id="pausas" i={n++} borde="border-rs-lime/30" titulo="Pausa automática de chats" texto="Cuánto tiempo queda pausado un chat que el bot derivó a una persona, antes de que el bot vuelva a atenderlo. También podés dejarlo indefinido y reactivarlo a mano desde la pestaña Chats pausados.">
            <PausaAutoForm config={leerPausaAuto(ctx.negocio.modulos)} />
          </Seccion>
        )}
      </div>
    </div>
  )
}
