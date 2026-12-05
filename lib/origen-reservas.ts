/**
 * Dominio propio para los links de reservas (https://reservas.ristosuite.com), servido por este CRM (ver proxy.ts).
 * Mientras no esté definido NEXT_PUBLIC_ORIGEN_RESERVAS (cuando el dominio ya apunte a Vercel), los links usan la dirección del CRM.
 */
export const ORIGEN_RESERVAS = (process.env.NEXT_PUBLIC_ORIGEN_RESERVAS ?? '').replace(/\/+$/, '')
