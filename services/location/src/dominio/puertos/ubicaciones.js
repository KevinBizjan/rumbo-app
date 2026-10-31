/**
 * Posiciones vigentes de los choferes e historial de puntos. Una posición más vieja que UBICACION_TTL_S
 * está vencida: ni `cercanos` ni `posicion` la devuelven.
 * @typedef {object} Ubicaciones
 * @property {(punto: { choferId: string, lat: number, lng: number, registradoEn: Date, enHistorial: boolean }) => Promise<void>} registrar
 *   Fija la última posición del chofer, salvo que ya tenga una más nueva, y agrega el punto al historial si `enHistorial`.
 * @property {(busqueda: { lat: number, lng: number, radioM: number, limite: number, ahora: Date }) => Promise<Array<{ choferId: string, distanciaM: number, lat: number, lng: number }>>} cercanos
 *   Choferes con posición vigente dentro del radio, del más cercano al más lejano (a igual distancia, por `choferId`).
 *   `distanciaM` viene sin redondear. `lat` y `lng` son la posición vigente del chofer.
 * @property {(consulta: { choferId: string, ahora: Date }) => Promise<{ lat: number, lng: number, registradoEn: Date } | null>} posicion
 *   null si el chofer no tiene posición o está vencida.
 * @property {(consulta: { choferId: string, desde: Date, hasta: Date }) => Promise<Array<{ lat: number, lng: number, registradoEn: Date }>>} recorrido
 *   Puntos del historial entre `desde` y `hasta` inclusive, en orden cronológico.
 * @property {(corte: { antesDe: Date }) => Promise<number>} purgar
 *   Borra los puntos del historial anteriores a `antesDe` y devuelve cuántos.
 */

export {};
