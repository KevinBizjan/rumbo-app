/**
 * @typedef {import('../oferta.js').Oferta} Oferta
 */

/**
 * Persistencia de las ofertas de un viaje a sus choferes candidatos. Hay a lo sumo una por par viaje-chofer.
 * @typedef {object} RepositorioOfertas
 * @property {(oferta: Oferta) => Promise<void>} crear  Falla si el chofer ya tiene una oferta para ese viaje.
 * @property {(viajeId: string, choferId: string) => Promise<Oferta | null>} buscarPorViajeYChofer
 */

export {};
