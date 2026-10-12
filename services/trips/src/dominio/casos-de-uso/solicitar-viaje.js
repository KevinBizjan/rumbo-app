import { Viaje } from '../viaje.js';

export function crearSolicitarViaje({ estimarViaje, viajes, reloj }) {
  return async function solicitarViaje({ usuario, origen, destino }) {
    const estimacion = await estimarViaje({ origen, destino });
    const viaje = Viaje.solicitar({ pasajeroId: usuario.id, origen, destino, estimacion, ahora: reloj.ahora() });
    return viajes.crear(viaje);
  };
}
