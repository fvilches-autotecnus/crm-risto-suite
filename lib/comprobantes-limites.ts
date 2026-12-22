/** Límites de los comprobantes de seña (los usan el formulario y el servidor). */
export const MAX_COMPROBANTES = 10
/** Los archivos se borran solos cuando la fecha de la reserva pasó hace más de estos días. */
export const DIAS_GUARDADO = 7
/** Lo que pesan, juntos, los archivos nuevos de un mismo guardado: el formulario entero no puede pasar de 4 MB (next.config). */
export const MAX_BYTES_GUARDADO = 3.5 * 1024 * 1024
/** Lo que puede pesar cada archivo. */
export const MAX_BYTES_ARCHIVO = 3.5 * 1024 * 1024
