'use client'

import { createContext, useContext } from 'react'
import { TZ_AR, formatoHoraDe, horaFmt, type FormatoHora } from '@/lib/fechas'

/** La zona horaria del negocio que se está viendo, para los componentes del navegador que muestran horas (el servidor se la pasa desde el layout). */
const Zona = createContext<string>(TZ_AR)
export const ZonaProvider = ({ zona, children }: { zona: string; children: React.ReactNode }) => <Zona.Provider value={zona}>{children}</Zona.Provider>
export const useZona = () => useContext(Zona)
/** 12 h o 24 h, según el país del negocio (Perú en 12 h). */
export const useFormatoHora = (): FormatoHora => formatoHoraDe(useContext(Zona))
/** Una hora («20:30:00») escrita según el formato del negocio; sin hora, `vacio`. */
export function Hora({ h, vacio = '—' }: { h: string | null | undefined; vacio?: string }) {
  const f = useFormatoHora()
  return <>{h ? horaFmt(h, f) : vacio}</>
}
