import { DatosInvalidos } from '../errores.js';

export const LIMITE_POR_DEFECTO = 20;
export const LIMITE_MAXIMO = 100;

export function crearListarMisViajes({ viajes }) {
  return async function listarMisViajes({ usuario, estado = null, limite = LIMITE_POR_DEFECTO, desde = null }) {
    if (!Number.isInteger(limite) || limite < 1 || limite > LIMITE_MAXIMO) {
      throw new DatosInvalidos(`limite debe ser un entero entre 1 y ${LIMITE_MAXIMO}`);
    }
    // Se pide uno de más: si llega, hay otra página y el cursor es el último que sí se devuelve.
    const encontrados = await viajes.listarDelUsuario({
      usuarioId: usuario.id,
      rol: usuario.rol,
      estado,
      limite: limite + 1,
      despuesDe: desde,
    });
    const items = encontrados.slice(0, limite);
    const ultimo = items.at(-1);
    const siguiente = encontrados.length > limite ? { creadoEn: ultimo.creadoEn, id: ultimo.id } : null;
    return { items, siguiente };
  };
}
