/**
 * Parámetros de la tarifa, en centavos enteros. Los edita el administrador.
 * @typedef {object} ParametrosDeTarifa
 * @property {number} baseCent
 * @property {number} porKmCent
 * @property {number} porMinCent
 * @property {number} minimaCent
 * @property {number} distanciaMaxM
 */

/**
 * @typedef {object} RepositorioParametros
 * @property {() => Promise<ParametrosDeTarifa>} obtener
 *   Si todavía no se cargaron lanza ErrorDeDominio con codigo SERVICIO_NO_DISPONIBLE: sin tarifa no se cotiza.
 * @property {(parametros: ParametrosDeTarifa) => Promise<ParametrosDeTarifa>} guardar  Reemplaza los parámetros vigentes.
 */

export {};
