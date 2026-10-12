/**
 * Estima distancia y duración entre dos puntos. No usa un servicio de mapas real.
 * @typedef {object} CalculadorDeRuta
 * @property {(origen: { lat: number, lng: number }, destino: { lat: number, lng: number }) => Promise<{ distanciaM: number, duracionS: number }>} calcular
 *   Ambos valores son enteros. La distancia es cero solo si origen y destino coinciden.
 */

export {};
