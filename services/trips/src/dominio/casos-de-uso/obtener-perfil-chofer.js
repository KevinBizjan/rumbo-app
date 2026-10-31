import { NoEncontrado } from '../errores.js';

export function crearObtenerPerfilChofer({ choferes }) {
  return async function obtenerPerfilChofer({ usuario }) {
    const chofer = await choferes.buscarPorId(usuario.id);
    if (!chofer) throw new NoEncontrado();
    return chofer;
  };
}
