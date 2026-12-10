/** Constantes de la pantalla /demo (demo para reuniones). El negocio de demostración es siempre el de dirección «demo». */
export const SLUG_DEMO = 'demo'

/** Cookie donde se guarda el negocio que se estaba mirando antes de entrar a la demo, para devolverlo al salir. */
export const DEMO_ANTES_COOKIE = 'rs_demo_antes'

/** Pantallas del CRM que la demo puede abrir (una lista fija: nunca una dirección que venga en el enlace). */
export const PANTALLAS_DEMO: { ruta: string; etiqueta: string }[] = [
  { ruta: '/', etiqueta: 'Inicio' },
  { ruta: '/reservas', etiqueta: 'Reservas' },
  { ruta: '/pedidos', etiqueta: 'Pedidos' },
  { ruta: '/clientes', etiqueta: 'Clientes' },
  { ruta: '/metricas', etiqueta: 'Métricas' },
]
const EXTRAS = ['/reservas?rango=todas', '/cumpleanos', '/vouchers', '/consultas', '/resenas', '/carta', '/programacion']
export const RUTAS_DEMO = new Set([...PANTALLAS_DEMO.map((p) => p.ruta), ...EXTRAS])

/** Pantallas que puede abrir un usuario de demo (sin el ?…): las de la demo más Salón, que aparece cuando la demo reserva eligiendo mesa. */
export const RUTAS_SOLO_DEMO = new Set([...[...RUTAS_DEMO].map((r) => r.split('?')[0]), '/mesas'])
