/**
 * Difunde los cambios de un viaje a quienes lo están siguiendo (SSE).
 * @typedef {{ tipo: 'estado' | 'posicion', datos: object }} EventoDeViaje
 *
 * @typedef {object} PublicadorDeEventos
 * @property {(viajeId: string, evento: EventoDeViaje) => void} publicar  No bloquea y nunca lanza.
 * @property {(viajeId: string, escuchador: (evento: EventoDeViaje) => void) => (() => void)} suscribir
 *   Devuelve la función que cancela la suscripción.
 */

export {};
