import { DatosInvalidos } from './errores.js';

export const LARGO_MINIMO = 10;
export const LARGO_MAXIMO = 128;

export function validarPassword(password) {
  if (typeof password !== 'string' || password.length < LARGO_MINIMO || password.length > LARGO_MAXIMO) {
    throw new DatosInvalidos(`La contraseña debe tener entre ${LARGO_MINIMO} y ${LARGO_MAXIMO} caracteres`);
  }
}
