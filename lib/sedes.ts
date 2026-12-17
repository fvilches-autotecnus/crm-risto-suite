import 'server-only'
import type { Contexto } from '@/lib/context'
import type { OpcionesSede } from '@/components/reservas-ui'
import { configuracionAviso } from '@/lib/notify'
import { cargarConfigReservas, cargarTiposReserva } from '@/lib/config-reservas-servidor'
import { cargarPorTurno } from '@/lib/turnos-servidor'

/** Opciones de sede/ubicación para los formularios y tablas de reservas. */
export async function cargarOpciones(ctx: Contexto): Promise<OpcionesSede> {
  const { data } = await ctx.supabase.from('ubicaciones').select('nombre, sucursal_id').eq('negocio_id', ctx.negocio.id).eq('activo', true).order('orden').order('nombre')
  const ubicaciones = (data ?? []).map((u) => ({ nombre: u.nombre, sucursal_id: u.sucursal_id as string | null }))
  // tipos de reserva que ya existen en los datos (se ofrecen en el formulario y en los filtros)
  const { data: ts } = await ctx.supabase.from('reservas').select('tipo_reserva').eq('negocio_id', ctx.negocio.id).limit(10000)
  const [catalogo, cfg] = await Promise.all([cargarTiposReserva(ctx), cargarConfigReservas(ctx)])
  const tipos = [...new Set([...catalogo.map((t) => t.clave), ...(ts ?? []).map((t) => t.tipo_reserva as string).filter(Boolean)])]
  // módulo RRPP: la lista y cuál aparece puesto al cargar una reserva: el vinculado a este usuario y, si no tiene, el de por defecto
  let rrpp: string[] | null = null, rrppDefecto: string | null = null
  if (ctx.modulosActivos.rrpp) {
    const [{ data: lista }, { data: mio }] = await Promise.all([
      ctx.supabase.from('rrpp').select('id, nombre, por_defecto').eq('negocio_id', ctx.negocio.id).order('nombre'),
      ctx.supabase.from('rrpp_usuarios').select('rrpp_id').eq('negocio_id', ctx.negocio.id).eq('user_id', ctx.userId).maybeSingle(),
    ])
    rrpp = (lista ?? []).map((x) => x.nombre as string)
    rrppDefecto = ((lista ?? []).find((x) => x.id === mio?.rrpp_id) ?? (lista ?? []).find((x) => x.por_defecto) ?? (lista ?? []).find((x) => x.nombre === 'OFICIAL'))?.nombre as string | undefined ?? null
  }
  return {
    porTurno: await cargarPorTurno(ctx.supabase, ctx.negocio.id),
    rrpp,
    rrppDefecto,
    tipos,
    tiposEtiquetas: Object.fromEntries(catalogo.map((t) => [t.clave, t.etiqueta])),
    tiposActivos: catalogo.filter((t) => t.activo).map((t) => t.clave),
    alertaAforo: cfg.alerta_aforo_pct,
    conPlano: ctx.modulosActivos.mesas && ((await ctx.supabase.from('salones').select('id', { count: 'exact', head: true }).eq('negocio_id', ctx.negocio.id).eq('activo', true)).count ?? 0) > 0,
    sedes: ctx.sedes.map((x) => ({ id: x.id, nombre: x.nombre })),
    nombresSede: Object.fromEntries(ctx.sedesTodas.map((x) => [x.id, x.nombre])),
    sedeDefault: ctx.sede?.id ?? null,
    ubicaciones,
    aviso: await configuracionAviso(ctx.negocio.id),
  }
}
