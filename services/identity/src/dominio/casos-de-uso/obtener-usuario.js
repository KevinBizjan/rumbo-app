import { NoEncontrado } from '../errores.js';
import { datosPublicos } from '../usuario.js';

export function crearObtenerUsuario({ usuarios }) {
  return async function obtenerUsuario(id) {
    const usuario = await usuarios.buscarPorId(id);
    if (!usuario) throw new NoEncontrado();
    return datosPublicos(usuario);
  };
}
