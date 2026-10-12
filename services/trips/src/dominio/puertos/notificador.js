/**
 * Aviso a un usuario. Es de mejor esfuerzo: una notificación perdida no deshace la operación que la originó.
 * @typedef {object} Notificador
 * @property {(aviso: { usuarioId: string, viajeId: string | null, tipo: string, mensaje: string }) => Promise<void>} notificar
 *   Nunca rechaza: si falla, el adaptador lo registra.
 */

export {};
