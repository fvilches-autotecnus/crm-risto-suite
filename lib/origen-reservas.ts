/**
 * Dominio propio para los links de reservas (https://reservas.ristosuite.com), servido por este CRM (ver proxy.ts).
 * Mientras no esté definido NEXT_PUBLIC_ORIGEN_RESERVAS (cuando el dominio ya apunte a Vercel), los links usan la dirección del CRM.
 */
export const ORIGEN_RESERVAS = (process.env.NEXT_PUBLIC_ORIGEN_RESERVAS ?? '').replace(/\/+$/, '')

/**
 * Dirección que ve el cliente para reservar, gestionar su reserva o usar la lista de espera (siempre seguida de /reservar/…):
 * reservas.ristosuite.app reenvía esas direcciones a este CRM. Recibe la dirección propia; fuera de producción la devuelve igual.
 */
export const origenPublico = (origen: string) => (origen === 'https://crm.ristosuite.app' ? 'https://reservas.ristosuite.app' : origen)
