/**
 * Cobro del viaje (simulado). Lo único simulado del sistema.
 * @typedef {object} PasarelaDeCobro
 * @property {(cobro: { viajeId: string, montoCent: number }) => Promise<{ estado: 'aprobado' | 'rechazado', referencia: string }>} cobrar
 *   `viajeId` es la referencia con la que una pasarela real deduplicaría un reintento.
 *   Si la pasarela no responde lanza ErrorDeDominio con codigo SERVICIO_NO_DISPONIBLE y registra la causa.
 */

export {};
