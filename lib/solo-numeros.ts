/** «El bot contesta solo a estos números» (lo inverso de los chats pausados). Se guarda en negocios.modulos.solo_numeros. */
export interface SoloNumeros { activo: boolean; numeros: string[] }

export const MAX_NUMEROS = 30

export function leerSoloNumeros(modulos: unknown): SoloNumeros {
  const v = (modulos as { solo_numeros?: { activo?: unknown; numeros?: unknown } } | null | undefined)?.solo_numeros
  return { activo: v?.activo === true, numeros: Array.isArray(v?.numeros) ? v.numeros.filter((x): x is string => typeof x === 'string') : [] }
}
