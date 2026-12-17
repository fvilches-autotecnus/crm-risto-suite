/**
 * Chats exceptuados: con el bot «apagado», a quién le sigue contestando. Se guarda en negocios.modulos.solo_numeros:
 * `activo` es el estado apagado (lo mueve el botón del bot) y `numeros` la lista, que se conserva aunque se encienda.
 */
export interface SoloNumeros { activo: boolean; numeros: string[] }

export const MAX_NUMEROS = 30

/**
 * ¿El bot de este negocio respeta la lista? Solo si tiene la clave cargada: se carga cuando a su flujo de n8n se le puso el filtro
 * «¿Número habilitado?». Sin filtro, el botón apaga el bot del todo (como siempre) y no hay exceptuados.
 */
export const haySoloNumeros = (modulos: unknown): boolean => typeof (modulos as { solo_numeros?: unknown } | null | undefined)?.solo_numeros === 'object'

export function leerSoloNumeros(modulos: unknown): SoloNumeros {
  const v = (modulos as { solo_numeros?: { activo?: unknown; numeros?: unknown } } | null | undefined)?.solo_numeros
  return { activo: v?.activo === true, numeros: Array.isArray(v?.numeros) ? v.numeros.filter((x): x is string => typeof x === 'string') : [] }
}

/** Apagado para quien escribe: por el interruptor general o porque solo contesta a los exceptuados. */
export const botApagado = (n: { bot_activo: boolean; modulos: unknown }): boolean => !n.bot_activo || leerSoloNumeros(n.modulos).activo

/** Si a un negocio se le saca el botón de apagado, su bot vuelve a contestar a todos (la lista se conserva). */
export function sinApagado(modulos: Record<string, unknown>): Record<string, unknown> {
  if (modulos.apagado_bot === true || !haySoloNumeros(modulos)) return modulos
  return { ...modulos, solo_numeros: { ...leerSoloNumeros(modulos), activo: false } }
}

/** El mismo número, escrito como sea (en Argentina, con o sin el 9 después del 54). Igual que la función de la base. */
export function mismoNumero(a: string, b: string): boolean {
  const c = (t: string) => { const d = t.replace(/\D/g, ''); return d.startsWith('549') ? '54' + d.slice(3) : d }
  return !!c(a) && c(a) === c(b)
}
