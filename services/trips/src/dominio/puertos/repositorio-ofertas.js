/**
 * @typedef {import('../oferta.js').Oferta} Oferta
 */

/**
 * Persistencia de las ofertas de un viaje a sus choferes candidatos. Hay a lo sumo una por par viaje-chofer.
 * @typedef {object} RepositorioOfertas
 * @property {(oferta: Oferta) => Promise<void>} crear  Falla si el chofer ya tiene una oferta para ese viaje.
 * @property {(viajeId: string, choferId: string) => Promise<Oferta | null>} buscarPorViajeYChofer
 * @property {(viajeId: string) => Promise<Oferta[]>} listarDelViaje  Todas las ofertas del viaje, ordenadas por `orden`.
 * @property {(choferId: string, ahora: Date) => Promise<Oferta[]>} listarVigentesDelChofer
 *   Solo las pendientes cuyo vencimiento es posterior a `ahora`, ordenadas por vencimiento y luego por viaje.
 * @property {(oferta: Oferta) => Promise<void>} guardar
 *   Escribe estado, vencimiento y respuesta de una oferta que existe, por id. Si no existe lanza NO_ENCONTRADO.
 *   Las ofertas de un viaje solo se modifican con el viaje bloqueado: ese bloqueo las protege.
 * @property {(viajeId: string) => Promise<void>} cancelarAbiertas
 *   Pasa a cancelada todas las ofertas pendientes y en espera del viaje. No toca las aceptadas ni las vencidas.
 */

export {};
