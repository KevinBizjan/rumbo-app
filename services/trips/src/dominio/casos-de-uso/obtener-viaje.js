import { NoEncontrado } from '../errores.js';

export function crearObtenerViaje({ viajes, ofertas, reloj }) {
  return async function obtenerViaje({ usuario, viajeId }) {
    const viaje = await viajes.buscarPorId(viajeId);
    const vista = viaje && (await vistaPara(usuario, viaje, { ofertas, reloj }));
    if (!vista) throw new NoEncontrado();
    return { viaje, vista };
  };
}

// 'completa' ve todo el viaje; 'oferta' es el chofer que solo tiene una oferta y no ve al pasajero.
async function vistaPara(usuario, viaje, { ofertas, reloj }) {
  if (usuario.rol === 'operador') return 'completa';
  if (usuario.rol === 'pasajero') return viaje.esDelPasajero(usuario.id) ? 'completa' : null;
  if (usuario.rol !== 'chofer') return null;
  if (viaje.esDelChofer(usuario.id)) return 'completa';
  const oferta = await ofertas.buscarPorViajeYChofer(viaje.id, usuario.id);
  return oferta?.estaVigente(reloj.ahora()) ? 'oferta' : null;
}
