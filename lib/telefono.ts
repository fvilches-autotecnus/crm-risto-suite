/**
 * Enlace para abrir el chat de WhatsApp de un teléfono, o null si no parece un número.
 * wa.me pide solo dígitos con código de país: a un número argentino sin él (característica + número) se le agrega 549.
 */
export function urlWhatsApp(tel: string | null | undefined): string | null {
  let d = String(tel ?? '').replace(/\D/g, '').replace(/^0+/, '')
  if (d.length === 10) d = '549' + d
  else if (d.length === 12 && d.startsWith('54') && !d.startsWith('549')) d = '549' + d.slice(2)
  return d.length >= 11 && d.length <= 15 ? `https://wa.me/${d}` : null
}
