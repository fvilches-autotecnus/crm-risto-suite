import { ImageResponse } from 'next/og'

export const ANCHO = 1080, ALTO = 1350

export interface DatosTarjeta { nombre: string; lema: string | null; logo: string | null; fondo: string; acento: string; texto: string; suave: string; linea: string; numero: number; filas: [string, string][] }

/** La tarjeta de «reserva confirmada» (1080×1350, pensada para mandarla por WhatsApp). Solo dibuja: los datos llegan armados. */
export function tarjetaReserva({ nombre, lema, logo, fondo, acento, texto, suave, linea, numero, filas }: DatosTarjeta) {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', background: fondo, color: texto, padding: '64px 80px' }}>
        {logo
          ? <img src={logo} height={140} style={{ height: 140, objectFit: 'contain', flexShrink: 0 }} />
          : <div style={{ display: 'flex', fontSize: 52, letterSpacing: 8, textTransform: 'uppercase', color: acento, textAlign: 'center' }}>{nombre}</div>}
        <svg width="100" height="100" viewBox="0 0 120 120" style={{ marginTop: 40, flexShrink: 0 }}>
          <circle cx="60" cy="60" r="56" fill="none" stroke={acento} strokeWidth="6" />
          <path d="M34 62 L53 81 L88 40" fill="none" stroke={acento} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div style={{ display: 'flex', marginTop: 26, flexShrink: 0, fontSize: 58, fontWeight: 700, letterSpacing: 5, color: acento, textTransform: 'uppercase' }}>Reserva confirmada</div>
        <div style={{ display: 'flex', marginTop: 10, flexShrink: 0, fontSize: 40, color: suave }}>{'N° ' + numero}</div>
        <div style={{ display: 'flex', flexDirection: 'column', width: '100%', marginTop: 40, flexShrink: 0, borderTop: `2px solid ${linea}` }}>
          {filas.map(([k, v]) => (
            <div key={k} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 6px', borderBottom: `2px solid ${linea}` }}>
              <div style={{ display: 'flex', fontSize: 30, letterSpacing: 3, textTransform: 'uppercase', color: suave }}>{k}</div>
              <div style={{ display: 'flex', fontSize: v.length > 26 ? 34 : 44, fontWeight: 700, textAlign: 'right', maxWidth: 640, justifyContent: 'flex-end' }}>{v}</div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', flex: 1 }} />
        <div style={{ display: 'flex', flexShrink: 0, marginTop: 24, fontSize: 40, color: texto, textAlign: 'center' }}>{lema || '¡Te esperamos!'}</div>
        {logo && <div style={{ display: 'flex', marginTop: 10, flexShrink: 0, fontSize: 28, color: suave }}>{nombre}</div>}
      </div>
    ),
    { width: ANCHO, height: ALTO },
  )
}
