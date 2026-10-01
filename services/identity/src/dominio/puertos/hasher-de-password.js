/**
 * Deriva y verifica hashes de contraseñas. El costo lo fija el adaptador.
 * @typedef {object} HasherDePassword
 * @property {(password: string) => Promise<string>} hashear
 * @property {(hash: string, password: string) => Promise<boolean>} verificar
 * @property {string} hashFicticio
 *   Hash válido para este hasher de una contraseña que nadie conoce. El login lo verifica cuando el
 *   email no existe, para tardar lo mismo que con una contraseña errónea.
 */

export {};
