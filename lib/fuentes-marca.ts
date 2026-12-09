import { Archivo, Rubik } from 'next/font/google'
import type { Fuente } from '@/lib/marca'

/**
 * Letras propias de las marcas. Se cargan desde el propio sitio (sin pedir nada a Google) y solo se usan si la marca del local la pide.
 *  · Rubik: la de Corner (manual de marca).
 *  · Archivo: grotesca ancha y gruesa, la más parecida a la de la tarjeta de La Surfera.
 */
const rubik = Rubik({ subsets: ['latin'], weight: ['400', '500', '600', '700'], display: 'swap' })
const archivo = Archivo({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], display: 'swap' })

export const estiloFuente = (f: Fuente | null | undefined) =>
  f === 'rubik' ? { fontFamily: rubik.style.fontFamily } : f === 'archivo' ? { fontFamily: archivo.style.fontFamily } : undefined
