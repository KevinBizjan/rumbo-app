import { puedeVerEventos } from '../autorizacion.js';
import { NoEncontrado } from '../errores.js';

export function crearAutorizarEventos({ viajes }) {
  return async function autorizarEventos({ usuario, viajeId }) {
    const viaje = await viajes.buscarPorId(viajeId);
    if (!viaje || !puedeVerEventos(usuario, viaje)) throw new NoEncontrado();
    return viaje;
  };
}
