/**
 * Caché de lectura con vencimiento. No decide seguridad ni cobro: si falla, quien la usa lee de la fuente.
 * @typedef {object} Cache
 * @property {(clave: string) => Promise<unknown | null>} leer  El valor guardado, o null si no hay o venció.
 * @property {(clave: string, valor: unknown, ttlS: number) => Promise<void>} escribir
 * @property {(...claves: string[]) => Promise<void>} borrar
 */

export {};
