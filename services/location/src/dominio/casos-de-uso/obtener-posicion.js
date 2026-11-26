import { NoEncontrado } from '../errores.js';

export function crearObtenerPosicion({ ubicaciones, reloj }) {
  return async function obtenerPosicion({ choferId }) {
    const posicion = await ubicaciones.posicion({ choferId, ahora: reloj.ahora() });
    if (!posicion) throw new NoEncontrado();
    return posicion;
  };
}
