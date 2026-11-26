import { Viaje } from '../viaje.js';

export function crearSolicitarViaje({ estimarViaje, iniciarBusqueda, uow, reloj }) {
  return async function solicitarViaje({ usuario, origen, destino }) {
    const estimacion = await estimarViaje({ origen, destino });
    const ahora = reloj.ahora();
    const viaje = Viaje.solicitar({ pasajeroId: usuario.id, origen, destino, estimacion, ahora });
    // La búsqueda consulta a location: va antes de abrir la transacción, que solo inserta.
    const ofertasIniciales = await iniciarBusqueda({ viaje, ahora });
    if (ofertasIniciales.length === 0) viaje.marcarSinChoferes({ ahora });

    return uow.ejecutar(async ({ viajes, ofertas }) => {
      const creado = await viajes.crear(viaje);
      for (const oferta of ofertasIniciales) await ofertas.crear(oferta);
      return creado;
    });
  };
}
