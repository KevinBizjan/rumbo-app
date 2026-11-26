/**
 * Zona de operación: un círculo donde se pueden pedir viajes.
 * @typedef {object} Zona
 * @property {string} id  uuid
 * @property {string} nombre
 * @property {{ lat: number, lng: number }} centro
 * @property {number} radioM  entero mayor que cero
 * @property {boolean} activa
 */

/**
 * @typedef {object} RepositorioZonas
 * @property {() => Promise<Zona[]>} listar  Todas, ordenadas por nombre y luego por id.
 * @property {() => Promise<Zona[]>} listarActivas  Solo las activas, con el mismo orden.
 * @property {(zona: Zona) => Promise<Zona>} guardar  Crea la zona con ese id o la reemplaza.
 */

export {};
