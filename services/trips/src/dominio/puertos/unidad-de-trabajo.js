/**
 * Ejecuta un trabajo como una sola transacción sobre varios repositorios.
 * Si el trabajo termina, todo se confirma; si lanza, no queda nada escrito.
 * Orden de bloqueo global: primero el viaje y después el chofer, nunca al revés.
 * @typedef {object} Repositorios
 * @property {import('./repositorio-viajes.js').RepositorioViajes} viajes
 * @property {import('./repositorio-choferes.js').RepositorioChoferes} choferes
 * @property {import('./repositorio-ofertas.js').RepositorioOfertas} ofertas
 *
 * @typedef {object} UnidadDeTrabajo
 * @property {<T>(trabajo: (repositorios: Repositorios) => Promise<T>) => Promise<T>} ejecutar
 *   Dos ejecuciones que bloquean la misma fila se esperan: la segunda ve lo confirmado por la primera.
 */

export {};
