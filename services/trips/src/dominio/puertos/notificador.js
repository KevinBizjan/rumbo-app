/**
 * Avisos a los usuarios. Guardarlos es de mejor esfuerzo: una notificación perdida no deshace la operación que la originó.
 * @typedef {object} Notificacion
 * @property {string} id
 * @property {string} tipo
 * @property {string} mensaje
 * @property {string | null} viajeId
 * @property {boolean} leida
 * @property {Date} creadoEn
 *
 * @typedef {object} Notificador
 * @property {(aviso: { usuarioId: string, viajeId: string | null, tipo: string, mensaje: string }) => Promise<void>} notificar
 *   Nunca rechaza: si falla, el adaptador lo registra.
 * @property {(consulta: { usuarioId: string, limite: number }) => Promise<Notificacion[]>} listarDelUsuario
 *   Los avisos del usuario, del más nuevo al más viejo, hasta `limite`. Nunca los de otro usuario.
 */

export {};
