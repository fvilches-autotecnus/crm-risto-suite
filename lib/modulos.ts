/**
 * Catálogo de módulos del CRM. El superadmin enciende o apaga cada uno por negocio (se guarda en negocios.modulos).
 * Un módulo apagado desaparece del menú y redirige al inicio si se entra por la dirección. Los módulos son independientes:
 * algunos "convienen" con otros (se encienden juntos por defecto y se explica por qué), pero nada obliga a tenerlos todos.
 */

export type ModuloClave =
  | 'reservas' | 'asistencia' | 'rrpp' | 'mesas' | 'shows' | 'carta' | 'pedidos' | 'promos' | 'lista_espera'
  | 'clientes' | 'consultas' | 'cumpleanos' | 'vouchers' | 'resenas' | 'fidelizacion' | 'campanas' | 'metricas' | 'resumen' | 'derivadas' | 'conversaciones'

export interface ModuloDef {
  clave: ModuloClave
  titulo: string
  texto: string
  grupo: 'Operación' | 'Clientes y marketing' | 'Análisis y bot'
  porDefecto: boolean
  /** Módulos con los que conviene tenerlo: al encenderlo se encienden juntos, pero cada uno se puede sacar (no es obligatorio). */
  conviene?: { con: ModuloClave[]; porque: string }
  /** Todavía no tiene pantallas completas: hoy es la carpeta del módulo (se ve como "en preparación"). */
  enPreparacion?: boolean
}

export const MODULOS: ModuloDef[] = [
  { clave: 'reservas', titulo: 'Reservas', texto: 'Reservas de mesas: agenda, aforo, ubicaciones, fechas bloqueadas y avisos al cliente.', grupo: 'Operación', porDefecto: true },
  { clave: 'asistencia', titulo: 'Asistencia', texto: 'Anotar en cada reserva cuántas personas vinieron y en qué mesa se sentaron. Sin necesidad de armar el plano del salón.', grupo: 'Operación', porDefecto: false, conviene: { con: ['reservas'], porque: 'la asistencia se anota sobre las reservas.' } },
  { clave: 'rrpp', titulo: 'RRPP', texto: 'Lista de relaciones públicas: al cargar o editar una reserva se elige quién la trajo.', grupo: 'Operación', porDefecto: false, conviene: { con: ['reservas'], porque: 'el RRPP se anota en las reservas.' } },
  { clave: 'mesas', titulo: 'Salón y mesas', texto: 'Plano del salón con sus mesas: asignar mesa a cada reserva, ver cuáles están libres, reservadas u ocupadas y mover el servicio en vivo.', grupo: 'Operación', porDefecto: false, conviene: { con: ['reservas'], porque: 'las mesas se asignan a las reservas; sin Reservas solo podrías ver el plano y marcar mesas ocupadas a mano.' } },
  { clave: 'shows', titulo: 'Shows', texto: 'Cartelera de shows y eventos, con imagen, fecha, ubicación y reserva de mesa o entradas.', grupo: 'Operación', porDefecto: false, conviene: { con: ['reservas'], porque: 'los shows se llenan con reservas de mesa; sin Reservas solo podrías mostrar la cartelera.' } },
  { clave: 'carta', titulo: 'Carta', texto: 'Carta digital: categorías, productos, precios y fotos. Sirve para que los clientes vean el menú (con o sin pedidos) y es la base de los pedidos.', grupo: 'Operación', porDefecto: false },
  { clave: 'pedidos', titulo: 'Pedidos', texto: 'Pedidos de los clientes (delivery y retiro) armados desde la carta digital.', grupo: 'Operación', porDefecto: false, conviene: { con: ['carta'], porque: 'los pedidos se arman eligiendo productos de la carta; sin carta cada pedido habría que escribirlo a mano y no habría precios ni disponibilidad.' } },
  { clave: 'promos', titulo: 'Promos de reservas', texto: 'Cada tipo de reserva puede tener una descripción y promos con precio por persona (por ejemplo, Cumpleaños: Promo 1 a $x, Promo 2 a $y). El cliente elige una al reservar y queda anotada en la reserva.', grupo: 'Operación', porDefecto: false, conviene: { con: ['reservas'], porque: 'las promos se ofrecen al reservar desde el sitio de reservas.' } },
  { clave: 'lista_espera', titulo: 'Lista de espera', texto: 'Cuando un horario está completo, el sitio de reservas ofrece anotarse. Si se libera lugar, se avisa al primero que entre y se le retiene mientras dura su link.', grupo: 'Operación', porDefecto: false, conviene: { con: ['reservas'], porque: 'la lista se arma con los horarios completos del sitio de reservas, según el aforo.' } },
  { clave: 'clientes', titulo: 'Clientes', texto: 'Base de clientes, su historial, notas y etiquetas.', grupo: 'Clientes y marketing', porDefecto: true },
  { clave: 'consultas', titulo: 'Consultas y reclamos', texto: 'Lo que escriben los clientes por WhatsApp y hay que responder o resolver.', grupo: 'Clientes y marketing', porDefecto: true },
  { clave: 'cumpleanos', titulo: 'Cumpleaños', texto: 'Próximos cumpleaños de clientes y su distribución por mes.', grupo: 'Clientes y marketing', porDefecto: true, conviene: { con: ['clientes'], porque: 'el cumpleaños se guarda en la ficha de cada cliente.' } },
  { clave: 'vouchers', titulo: 'Vouchers', texto: 'Códigos de beneficio y su estado de uso.', grupo: 'Clientes y marketing', porDefecto: true, conviene: { con: ['clientes'], porque: 'cada voucher se asocia a un cliente y se ve en su ficha.' } },
  { clave: 'resenas', titulo: 'Reseñas', texto: 'Reseñas conseguidas, puntaje promedio y resumen con IA.', grupo: 'Clientes y marketing', porDefecto: true, conviene: { con: ['clientes'], porque: 'cada reseña se asocia a un cliente y se ve en su ficha.' } },
  { clave: 'fidelizacion', titulo: 'Fidelización', texto: 'Premia a los clientes que vuelven: un voucher automático al llegar a cierta cantidad de visitas.', grupo: 'Clientes y marketing', porDefecto: false, conviene: { con: ['reservas', 'clientes', 'vouchers'], porque: 'las visitas salen de las reservas, los premios se asignan a la ficha del cliente y se entregan como vouchers.' } },
  { clave: 'campanas', titulo: 'Campañas', texto: 'Seguimiento de las campañas de marketing: a quién se mandó cada mensaje (oculto por defecto).', grupo: 'Clientes y marketing', porDefecto: false, conviene: { con: ['clientes'], porque: 'las campañas registran a qué clientes se les mandó cada mensaje.' } },
  { clave: 'metricas', titulo: 'Métricas', texto: 'Gráficos de reservas y de pedidos: evolución, ventas, horarios fuertes y clientes recurrentes.', grupo: 'Análisis y bot', porDefecto: true, conviene: { con: ['reservas'], porque: 'las métricas se calculan con las reservas y/o los pedidos: con que el negocio use uno de los dos alcanza (si solo tiene pedidos, sacá Reservas).' } },
  { clave: 'resumen', titulo: 'Resumen del dueño', texto: 'Pantalla para el dueño: lo que el asistente hizo en el mes, clientes habituales que dejaron de venir, ocupación de las próximas 48 horas y los mejores clientes (solo dueños y administradores).', grupo: 'Análisis y bot', porDefecto: false, conviene: { con: ['clientes'], porque: 'los clientes habituales y los mejores clientes salen de la base de clientes.' } },
  { clave: 'derivadas', titulo: 'Derivadas', texto: 'Reservas que toma el bot pero administra otra producción (oculto por defecto).', grupo: 'Análisis y bot', porDefecto: false, conviene: { con: ['reservas'], porque: 'son reservas que toma el bot: sin el módulo de Reservas no hay con qué relacionarlas.' } },
  { clave: 'conversaciones', titulo: 'Conversaciones', texto: 'Chats del bot de WhatsApp (oculto por defecto).', grupo: 'Análisis y bot', porDefecto: false },
]

export type ModulosActivos = Record<ModuloClave, boolean>

/** Combinaciones frecuentes para configurar un negocio nuevo de un clic. */
export const PRESETS: { id: string; titulo: string; activos: ModuloClave[] }[] = [
  { id: 'reservas', titulo: 'Solo reservas', activos: ['reservas'] },
  { id: 'reservas_carta', titulo: 'Reservas con carta', activos: ['reservas', 'carta'] },
  { id: 'reservas_shows', titulo: 'Reservas y shows', activos: ['reservas', 'shows'] },
  { id: 'carta', titulo: 'Solo carta (menú digital)', activos: ['carta'] },
  { id: 'pedidos', titulo: 'Solo pedidos', activos: ['carta', 'pedidos'] },
  { id: 'reservas_pedidos', titulo: 'Reservas y pedidos', activos: ['reservas', 'carta', 'pedidos'] },
  { id: 'todo', titulo: 'Todo', activos: MODULOS.map((m) => m.clave) },
]
/** Módulos que se mantienen en los atajos (los de clientes y marketing que vienen encendidos por defecto). */
export const BASE_PRESET: ModuloClave[] = MODULOS.filter((m) => m.porDefecto && m.grupo === 'Clientes y marketing').map((m) => m.clave)

/** Al encender un módulo, también se encienden los módulos con los que conviene (el usuario puede volver a apagarlos). */
export function conSugeridos(m: ModulosActivos, clave: ModuloClave): ModulosActivos {
  const r = { ...m, [clave]: true }
  for (const q of MODULOS.find((d) => d.clave === clave)?.conviene?.con ?? []) r[q] = true
  return r
}

/** Lo que está efectivamente activo según lo guardado en negocios.modulos (lo que no está guardado toma su valor por defecto). */
export function resolverModulos(raw: Record<string, unknown> | null | undefined): ModulosActivos {
  const base = {} as ModulosActivos
  for (const d of MODULOS) base[d.clave] = typeof raw?.[d.clave] === 'boolean' ? (raw[d.clave] as boolean) : d.porDefecto
  return base
}

/** Lee los checkboxes de un formulario (name = clave del módulo). Cada módulo es independiente: se guarda exactamente lo que se marcó. */
export function leerModulosForm(fd: FormData): ModulosActivos {
  const m = {} as ModulosActivos
  for (const d of MODULOS) m[d.clave] = fd.get(d.clave) === 'on'
  return m
}

export const clavesModulos = MODULOS.map((m) => m.clave)

// ─────────────────────────── módulos por sede
// El negocio define qué módulos tiene; cada sede puede APAGAR algunos (nunca prender lo que el negocio no tiene).
// Solo los módulos operativos se pueden apagar por sede: lo demás (clientes, vouchers, campañas…) es del negocio entero.

export const MODULOS_POR_SEDE: ModuloClave[] = ['reservas', 'asistencia', 'mesas', 'shows', 'carta', 'pedidos', 'consultas', 'derivadas']

/** Los módulos del negocio menos los que esa sede apagó (`apagados` = { clave: false }). */
export function aplicarSede(base: ModulosActivos, apagados: Record<string, unknown> | null | undefined): ModulosActivos {
  const r = { ...base }
  for (const c of MODULOS_POR_SEDE) if (apagados?.[c] === false) r[c] = false
  return r
}

/** Con varias sedes a la vista, un módulo está activo si lo usa alguna de ellas. */
export function unionModulos(base: ModulosActivos, lista: ModulosActivos[]): ModulosActivos {
  if (lista.length === 0) return base
  const r = { ...base }
  for (const c of MODULOS_POR_SEDE) r[c] = lista.some((m) => m[c])
  return r
}
