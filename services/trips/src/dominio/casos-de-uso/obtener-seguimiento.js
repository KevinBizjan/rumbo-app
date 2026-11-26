import { puedeSeguir } from '../autorizacion.js';
import { NoEncontrado } from '../errores.js';

export function crearObtenerSeguimiento({ viajes, choferes, ubicaciones }) {
  return async function obtenerSeguimiento({ usuario, viajeId }) {
    const viaje = await viajes.buscarPorId(viajeId);
    if (!viaje || !puedeSeguir(usuario, viaje)) throw new NoEncontrado();
    const chofer = await choferes.buscarPorId(viaje.choferId);
    // Si location no responde la posición es null: nunca se muestra una vencida ni la de otro chofer.
    const posicion = await ubicaciones.obtenerPosicion(viaje.choferId);
    return { viaje, chofer, posicion };
  };
}
