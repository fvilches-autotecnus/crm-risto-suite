'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { RUTAS_SOLO_DEMO } from '@/lib/demo'
import { useLayoutEffect, useRef, useState } from 'react'
import { Armchair, BarChart3, Bot, Inbox, BookOpen, BookOpenText, Building2, Cake, CalendarCheck, CalendarDays, ClipboardList, Clapperboard, CornerUpRight, Gift, Megaphone, LayoutGrid, Scale, MessageCircleQuestion, MessagesSquare, MonitorSmartphone, PauseCircle, Hourglass, Settings, ShoppingBag, Smartphone, Star, Ticket, Users, Sparkles, type LucideIcon, UserCheck } from 'lucide-react'

interface Tab { href: string; label: string; icon: LucideIcon; modulo?: string }

// Todas las pantallas; el módulo (si lo tiene) decide si el negocio la ve.
const TABS: Tab[] = [
  { href: '/', label: 'Inicio', icon: LayoutGrid },
  { href: '/resumen', label: 'Resumen', icon: Sparkles, modulo: 'resumen' },
  { href: '/reservas', label: 'Reservas', icon: CalendarCheck, modulo: 'reservas' },
  { href: '/programacion', label: 'Programación', icon: CalendarDays, modulo: 'programacion' },
  { href: '/lista-espera', label: 'Lista de espera', icon: Hourglass, modulo: 'lista_espera' },
  { href: '/mesas', label: 'Salón', icon: Armchair, modulo: 'mesas' },
  { href: '/shows', label: 'Shows', icon: Clapperboard, modulo: 'shows' },
  { href: '/pedidos', label: 'Pedidos', icon: ShoppingBag, modulo: 'pedidos' },
  { href: '/carta', label: 'Carta', icon: BookOpen, modulo: 'carta' },
  { href: '/cumpleanos', label: 'Cumpleaños', icon: Cake, modulo: 'cumpleanos' },
  { href: '/derivadas', label: 'Derivadas', icon: CornerUpRight, modulo: 'derivadas' },
  { href: '/vouchers', label: 'Vouchers', icon: Ticket, modulo: 'vouchers' },
  { href: '/fidelizacion', label: 'Fidelización', icon: Gift, modulo: 'fidelizacion' },
  { href: '/campanas', label: 'Campañas', icon: Megaphone, modulo: 'campanas' },
  { href: '/metricas', label: 'Métricas', icon: BarChart3, modulo: 'metricas' },
  { href: '/resenas', label: 'Reseñas', icon: Star, modulo: 'resenas' },
  { href: '/clientes', label: 'Clientes', icon: Users, modulo: 'clientes' },
  { href: '/consultas', label: 'Consultas y reclamos', icon: MessageCircleQuestion, modulo: 'consultas' },
  { href: '/pausados', label: 'Chats pausados', icon: PauseCircle, modulo: 'pausados' },
  { href: '/conversaciones', label: 'Conversaciones', icon: MessagesSquare, modulo: 'conversaciones' },
  { href: '/conexion', label: 'Conexión', icon: Smartphone, modulo: 'conexion' },
  { href: '/configuracion', label: 'Configuración', icon: Settings },
  { href: '/ayuda', label: 'Ayuda', icon: BookOpenText },
]

// Grupos: arriba se elige el tema y abajo se ven sus pestañas. Un grupo sin pestañas visibles para el negocio o el rol no aparece.
const GRUPOS: { id: string; label: string; icon: LucideIcon; hrefs: string[] }[] = [
  { id: 'operacion', label: 'Operación', icon: ClipboardList, hrefs: ['/', '/reservas', '/programacion', '/lista-espera', '/mesas', '/pedidos', '/shows', '/carta', '/derivadas', '/consultas', '/pausados'] },
  { id: 'clientes', label: 'Clientes y marketing', icon: Users, hrefs: ['/clientes', '/cumpleanos', '/vouchers', '/fidelizacion', '/campanas', '/resenas'] },
  { id: 'analisis', label: 'Análisis', icon: BarChart3, hrefs: ['/resumen', '/metricas'] },
  { id: 'bot', label: 'Bot y WhatsApp', icon: Bot, hrefs: ['/conversaciones', '/conexion'] },
]
const SUELTAS = ['/configuracion', '/ayuda']   // siempre a la derecha, no pertenecen a un solo tema
/**
 * Trae una pestaña al centro de su barra horizontal moviendo SOLO esa barra. No usa scrollIntoView porque ese método también mueve la página que contiene al CRM
 * (por ejemplo dentro de los marcos de la pantalla /demo) y la deja corrida.
 */
function centrarEnBarra(el: HTMLElement) {
  let barra: HTMLElement | null = el.parentElement
  while (barra && !/(auto|scroll)/.test(getComputedStyle(barra).overflowX)) barra = barra.parentElement
  if (!barra) return
  const e = el.getBoundingClientRect(), b = barra.getBoundingClientRect()
  barra.scrollTo({ left: barra.scrollLeft + (e.left - b.left) - (barra.clientWidth - e.width) / 2, behavior: 'smooth' })
}

const PLATAFORMA: Tab[] = [{ href: '/comparar', label: 'Comparar', icon: Scale }, { href: '/interacciones', label: 'Interacciones', icon: Inbox }, { href: '/administracion', label: 'Administración', icon: Building2 }, { href: '/demo', label: 'Demo', icon: MonitorSmartphone }]   // solo superadmin

interface Grupo { id: string; label: string; icon: LucideIcon; tabs: Tab[] }

export default function Nav({ esSuperadmin = false, soloAnalitica = false, soloDemo = false, pausados = 0, exceptuados = false, modulos = {} }: { esSuperadmin?: boolean; soloAnalitica?: boolean; soloDemo?: boolean; pausados?: number; exceptuados?: boolean; modulos?: Record<string, boolean> }) {
  const pathname = usePathname()
  // con el bot apagado, la pestaña de chats pausados muestra los exceptuados
  const tabs = exceptuados ? TABS.map((t) => (t.href === '/pausados' ? { ...t, label: 'Chats exceptuados', icon: UserCheck } : t)) : TABS
  const visibles = tabs.filter((t) => (!soloAnalitica || ['/resumen', '/metricas', '/cumpleanos', '/ayuda'].includes(t.href)) && (!soloDemo || RUTAS_SOLO_DEMO.has(t.href)) && (!t.modulo || modulos[t.modulo] === true))   // soloAnalitica: rol marketing
  const porHref = new Map(visibles.map((t) => [t.href, t]))
  const grupos: Grupo[] = GRUPOS.map((g) => ({ id: g.id, label: g.label, icon: g.icon, tabs: g.hrefs.flatMap((h) => porHref.get(h) ?? []) })).filter((g) => g.tabs.length > 0)
  if (esSuperadmin) grupos.push({ id: 'plataforma', label: 'Plataforma', icon: Building2, tabs: PLATAFORMA })
  const sueltas = SUELTAS.flatMap((h) => porHref.get(h) ?? [])

  const todas = [...grupos.flatMap((g) => g.tabs), ...sueltas]
  const activo = todas.find((t) => (t.href === '/' ? pathname === '/' : pathname.startsWith(t.href)))?.href ?? null
  const grupoActivo = grupos.find((g) => g.tabs.some((t) => t.href === activo)) ?? null
  const claveActiva = grupoActivo?.id ?? activo   // el elemento de arriba que se ilumina: el grupo, o la pestaña suelta

  const refs = useRef<Record<string, HTMLAnchorElement | null>>({})
  const refsHijas = useRef<Record<string, HTMLAnchorElement | null>>({})
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null)

  // La "pastilla" lima se desliza hasta el grupo activo y lo trae a la vista en pantallas chicas; lo mismo con la pestaña activa de abajo.
  useLayoutEffect(() => {
    const el = claveActiva ? refs.current[claveActiva] : null
    if (!el) { setPill(null); return }
    setPill({ left: el.offsetLeft, width: el.offsetWidth })
    centrarEnBarra(el)
  }, [claveActiva, grupos.length, sueltas.length])
  useLayoutEffect(() => {
    if (activo) { const el = refsHijas.current[activo]; if (el) centrarEnBarra(el) }
  }, [activo])

  const clase = (on: boolean) => 'relative z-10 inline-flex h-8 shrink-0 items-center gap-2 rounded-[10px] border px-3.5 text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rs-lime/50 ' + (on ? 'border-transparent font-semibold text-rs-on-lime' : 'border-rs-control text-rs-muted hover:bg-rs-raised hover:text-rs-text')
  const aviso = (n: number, on: boolean) => <span aria-label={`${n} chats pausados`} className={'rounded-full px-1.5 text-[11px] font-bold tabular-nums ' + (on ? 'bg-rs-on-lime/15 text-rs-on-lime' : 'bg-rs-warn/20 text-rs-warn')}>{n > 99 ? '99+' : n}</span>

  return (
    <div className="mx-auto max-w-[1280px] px-4 pb-3">
      <nav aria-label="Secciones" className="overflow-x-auto">
        <div className="relative flex w-max min-w-full items-center gap-2">
          {pill && <span aria-hidden className="absolute inset-y-0 rounded-[10px] bg-rs-lime shadow-[0_0_22px_-6px_rgba(200,230,43,.7)] transition-[left,width] duration-300 ease-[cubic-bezier(.22,1,.36,1)]" style={{ left: pill.left, width: pill.width }} />}
          {grupos.map((g) => {
            const on = g.id === claveActiva
            return (
              <Link key={g.id} href={g.tabs[0].href} ref={(el) => { refs.current[g.id] = el }} aria-current={on ? 'true' : undefined} className={clase(on)}>
                <g.icon size={15} className={'transition-transform duration-200 ' + (on ? 'scale-110' : '')} />
                {g.label}
                {g.id === 'operacion' && pausados > 0 && !on && aviso(pausados, false)}
              </Link>
            )
          })}
          {sueltas.length > 0 && (
            <div className="ml-auto flex shrink-0 items-center gap-2 pl-2">
              {sueltas.map((t) => {
                const on = t.href === claveActiva
                return (
                  <Link key={t.href} href={t.href} ref={(el) => { refs.current[t.href] = el }} aria-current={on ? 'page' : undefined} className={clase(on)}>
                    <t.icon size={15} className={'transition-transform duration-200 ' + (on ? 'scale-110' : '')} />
                    {t.label}
                  </Link>
                )
              })}
            </div>
          )}
        </div>
      </nav>

      {grupoActivo && grupoActivo.tabs.length > 1 && (
        <nav aria-label={`Secciones de ${grupoActivo.label}`} className="mt-2 overflow-x-auto">
          <div className="flex w-max gap-1.5">
            {grupoActivo.tabs.map(({ href, label, icon: Icon }) => {
              const on = href === activo
              return (
                <Link
                  key={href}
                  href={href}
                  ref={(el) => { refsHijas.current[href] = el }}
                  aria-current={on ? 'page' : undefined}
                  className={'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rs-lime/50 ' + (on ? 'border-rs-lime/40 bg-rs-lime/10 text-rs-text' : 'border-transparent text-rs-muted hover:bg-rs-raised hover:text-rs-text')}
                >
                  <Icon size={13} className={on ? 'text-rs-lime' : ''} />
                  {label}
                  {href === '/pausados' && pausados > 0 && aviso(pausados, false)}
                </Link>
              )
            })}
          </div>
        </nav>
      )}
    </div>
  )
}
