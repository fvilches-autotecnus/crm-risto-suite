// Códigos de error del sitio público de reservas. Se muestran al cliente ("Código de error: #1001. Consultar con soporte técnico.")
// para saber qué falló cuando avisa. Cada número identifica UNA causa; no se reutilizan ni se cambian de significado.
// Rangos: 1xxx = enviar la solicitud · 2xxx = horarios · 3xxx = plano de mesas · 4xxx = servidor · 5xxx = pantalla final / WhatsApp.

export const CODIGOS_ERROR = {
  1001: 'Enviar la solicitud: no hubo respuesta en 20 s (conexión lenta o cortada).',
  1002: 'Enviar la solicitud: no se pudo conectar con el servidor (sin internet, bloqueo del navegador, extensión o red) y el método de respaldo también falló.',
  1003: 'Enviar la solicitud: el servidor respondió con un error HTTP (500, 404, etc.) y el método de respaldo también falló.',
  1004: 'Enviar la solicitud: la respuesta del servidor llegó ilegible (no era JSON).',
  2001: 'Horarios: no hubo respuesta en 15 s al consultarlos.',
  2002: 'Horarios: falló la conexión al consultarlos.',
  2003: 'Horarios: el servidor no pudo consultarlos (error de la base de datos).',
  3001: 'Plano de mesas: no hubo respuesta en 15 s al cargarlo.',
  3002: 'Plano de mesas: falló la conexión al cargarlo.',
  3003: 'Plano de mesas: el servidor no pudo cargarlo.',
  4001: 'Servidor: la base de datos no respondió o dio error al guardar la solicitud.',
  4002: 'Servidor: la base de datos devolvió un error que el sitio no sabe explicar (queda en los registros de Vercel con el texto real).',
  4003: 'Servidor: error inesperado al procesar el envío (excepción en la ruta /enviar).',
  5001: 'Pantalla final: pasaron 4 s desde que se intentó abrir WhatsApp y la página seguía a la vista (WhatsApp no se abrió).',
} as const
export type CodigoError = keyof typeof CODIGOS_ERROR

/** Agrega el código al final de un mensaje para el cliente. */
export const conCodigo = (mensaje: string, codigo: CodigoError) => `${mensaje} Código de error: #${codigo}. Consultar con soporte técnico.`
