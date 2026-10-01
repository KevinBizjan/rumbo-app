/**
 * Emite el token de sesión. La firma, el algoritmo y la duración los fija el adaptador.
 * @typedef {object} EmisorDeTokens
 * @property {(sujeto: { id: string, rol: import('./repositorio-usuarios.js').Rol }) => Promise<{ token: string, expiraEn: Date }>} emitir
 */

export {};
