import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// Refresca la sesión de Supabase en cada request y manda a /login si no hay usuario.
export async function proxy(request: NextRequest) {
  // carta.ristosuite.app/<negocio>: la carta de SOLO LECTURA (sin pedidos) en un dominio corto, sin pasar por el login.
  // Se reescribe hacia /carta/<negocio>/ver; si la dirección no es un solo tramo (por ejemplo la raíz) muestra "carta no disponible".
  if (request.headers.get('host')?.split(':')[0] === 'carta.ristosuite.app') {
    const tramos = request.nextUrl.pathname.split('/').filter(Boolean)
    const slug = tramos.length === 1 && /^[a-z0-9-]+$/i.test(tramos[0]) ? tramos[0].toLowerCase() : 'no-existe'
    return NextResponse.rewrite(new URL(`/carta/${slug}/ver`, request.url))
  }
  // reservas.ristosuite.com/<local> (sitio de reservas), /<local>/e/<código> (lugar de la lista de espera) y /<local>/r/<código> (gestionar reserva).
  // En este dominio solo existe lo público: ni el panel ni el login.
  if (request.headers.get('host')?.split(':')[0] === 'reservas.ristosuite.com') {
    const { pathname, search } = request.nextUrl
    if (pathname.startsWith('/reservar/')) return NextResponse.next()
    const [slug, tipo, codigo, ...resto] = pathname.split('/').filter(Boolean)
    const valido = slug && /^[a-z0-9-]+$/i.test(slug) && resto.length === 0 && (!tipo || ((tipo === 'e' || tipo === 'r') && codigo && /^[a-z0-9]+$/i.test(codigo)))
    if (!valido) return new NextResponse('No encontrado', { status: 404 })
    return NextResponse.rewrite(new URL(`/reservar/${slug.toLowerCase()}${tipo ? `/${tipo}/${codigo}` : ''}${search}`, request.url))
  }
  // La ruta que se pide, para que el contexto del panel pueda cortar lo que un rol no ve. Siempre se pisa: nunca vale uno enviado por el cliente.
  const conRuta = () => { const h = new Headers(request.headers); h.set('x-pathname', request.nextUrl.pathname); return h }
  let response = NextResponse.next({ request: { headers: conRuta() } })

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request: { headers: conRuta() } })
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
      },
    },
  })

  // getClaims valida el JWT localmente (sin ir a la red) cuando el proyecto usa claves asimétricas
  const { data } = await supabase.auth.getClaims()
  const usuario = data?.claims?.sub
  const { pathname } = request.nextUrl
  if (pathname === '/salir') return response   // cerrar sesión funciona aunque la sesión ya haya vencido
  if (pathname.startsWith('/carta/')) return response   // carta pública (la ven los clientes sin iniciar sesión)
  if (pathname.startsWith('/reservar/')) return response   // sitio público de reservas
  if (pathname.startsWith('/shows/')) return response   // cartelera pública de shows

  if (!usuario && pathname !== '/login') {
    // Una acción (botón, formulario) enviada con la sesión vencida: una redirección común la dejaba "sin respuesta" en pantalla.
    // Con este encabezado Next lleva al navegador a /login (igual que cuando una acción hace redirect()).
    if (request.headers.get('next-action')) return new NextResponse(null, { status: 200, headers: { 'x-action-redirect': '/login;push', 'Cache-Control': 'no-store' } })
    return NextResponse.redirect(new URL('/login', request.url))
  }
  if (usuario && pathname === '/login') {
    return NextResponse.redirect(new URL('/', request.url))
  }
  return response
}

export const config = {
  // Sin pasar por el login: archivos estáticos, la app instalable (manifest, service worker, íconos: el navegador los pide sin sesión)
  // y /api/push/evento y /api/comprobantes/limpiar (los llama la base; se autentican con un secreto propio).
  matcher: ['/((?!_next/static|_next/image|favicon.ico|logo.jpeg|marcas/|manifest.webmanifest|sw.js|icons/|api/push/evento|api/comprobantes/limpiar).*)'],
}
