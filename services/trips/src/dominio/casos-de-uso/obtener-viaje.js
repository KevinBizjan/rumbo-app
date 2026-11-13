import { esParticipante, vistaDelViaje } from '../autorizacion.js';
import { NoEncontrado } from '../errores.js';

export function crearObtenerViaje({ viajes, ofertas, reloj }) {
  return async function obtenerViaje({ usuario, viajeId }) {
    const viaje = await viajes.buscarPorId(viajeId);
    if (!viaje) throw new NoEncontrado();
    const oferta = usuario.rol === 'chofer' ? await ofertas.buscarPorViajeYChofer(viaje.id, usuario.id) : null;
    const vista = vistaDelViaje(usuario, viaje, { oferta, ahora: reloj.ahora() });
    if (!vista) throw new NoEncontrado();
    const cobro = viaje.estado === 'finalizado' && esParticipante(usuario, viaje) ? await viajes.buscarCobro(viaje.id) : null;
    return { viaje, vista, cobro };
  };
}
