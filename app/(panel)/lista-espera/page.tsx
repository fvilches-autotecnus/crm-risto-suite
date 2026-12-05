import { redirect } from 'next/navigation'
import ListaEsperaAdmin from '@/components/lista-espera-ui'
import { getContexto } from '@/lib/context'
import { hoyEn } from '@/lib/fechas'
import { createAdminClient } from '@/lib/supabase/server'
import { CONFIG_ESPERA_DEFECTO, type ConfigEspera, type EntradaEspera } from '@/lib/lista-espera'

export default async function ListaEsperaPage() {
  const ctx = await getContexto()
  if (!ctx.modulosActivos.lista_espera) redirect('/')
  const { supabase, negocio } = ctx
  const hoy = hoyEn(negocio.zona_horaria)
  const admin = createAdminClient()
  await admin.rpc('lista_espera_actualizar', { p_negocio: negocio.id })   // vencimientos y turnos que ya cerraron
  let q = supabase.from('lista_espera').select('id, fecha, hora, personas, ubicacion, ubicacion_ofrecida, nombre, telefono, estado, token, anotada_en, vence_en, nota, sucursal_id, observaciones').eq('negocio_id', negocio.id).neq('estado', 'pendiente').gte('fecha', hoy).order('fecha').order('anotada_en').limit(500)
  if (ctx.sede) q = q.eq('sucursal_id', ctx.sede.id)
  else if (!ctx.sinRestriccionSede) q = q.in('sucursal_id', ctx.sedes.map((s) => s.id))
  const [{ data: entradas }, { data: cfg }, { data: conLugar }, { data: ubic }] = await Promise.all([
    q,
    supabase.from('lista_espera_config').select('envio, ventanas, dia_desde, dia_hasta, horas_urgente, vencimiento_min, vencimiento_urgente_min, whatsapp, origen').eq('negocio_id', negocio.id).maybeSingle(),
    admin.rpc('lista_espera_con_lugar', { p_negocio: negocio.id }),
    supabase.from('ubicaciones').select('nombre, sucursal_id').eq('negocio_id', negocio.id).eq('activo', true).order('orden').order('nombre'),
  ])
  const config = (cfg ? { ...CONFIG_ESPERA_DEFECTO, ...cfg, dia_desde: String(cfg.dia_desde).slice(0, 5), dia_hasta: String(cfg.dia_hasta).slice(0, 5) } : CONFIG_ESPERA_DEFECTO) as ConfigEspera
  const partes = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: negocio.zona_horaria || 'America/Argentina/Buenos_Aires' }).format(new Date())
  return (
    <ListaEsperaAdmin
      entradas={((entradas ?? []) as EntradaEspera[]).map((e) => ({ ...e, hora: e.hora.slice(0, 5) }))}
      conLugar={(conLugar ?? []) as string[]} config={config} hoy={hoy} ahora={partes} zona={negocio.zona_horaria || 'America/Argentina/Buenos_Aires'}
      ubicaciones={[...new Set((ubic ?? []).filter((u) => !ctx.sede || !u.sucursal_id || u.sucursal_id === ctx.sede.id).map((u) => u.nombre as string).filter((n) => !/^cualquier/i.test(n)))]}
      negocio={negocio.nombre} slug={negocio.slug} whatsappLocal={String(ctx.sede?.whatsapp_nro || negocio.whatsapp_nro || '')} puedeEscribir={ctx.puedeEscribir} puedeAdministrar={ctx.puedeAdministrar}
    />
  )
}
