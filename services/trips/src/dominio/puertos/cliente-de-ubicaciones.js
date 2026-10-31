/**
 * Consulta al servicio location. Solo conoce posiciones: no sabe si un chofer está habilitado ni libre.
 * Cuando location no responde (falla, timeout, estado >= 500) el adaptador lo registra y devuelve
 * lista vacía o null, nunca lanza: el dominio decide qué hacer sin ubicación (falla cerrado).
 * @typedef {object} ClienteDeUbicaciones
 * @property {(busqueda: { lat: number, lng: number, radioM: number, limite: number }) => Promise<Array<{ choferId: string, distanciaM: number, lat: number, lng: number }>>} buscarCandidatos
 *   Choferes con posición vigente dentro del radio, ordenados por distancia.
 * @property {(choferId: string) => Promise<{ lat: number, lng: number, actualizadoEn: Date } | null>} obtenerPosicion
 *   null si no hay posición vigente o si location no respondió.
 * @property {(consulta: { choferId: string, desde: Date, hasta: Date }) => Promise<{ distanciaM: number } | null>} obtenerRecorrido
 *   Distancia recorrida en el intervalo. null si location no respondió.
 */

export {};
