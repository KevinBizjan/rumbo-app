import { avisoSinChoferes } from '../avisos.js';
import { eventoDeEstado } from '../eventos.js';

const VIAJES_POR_CICLO = 50;

// Busca y crea las ofertas en la misma transacción que marca la búsqueda como iniciada: si el proceso cae a la mitad
// no queda un viaje marcado sin ofertas. Hay una llamada de red a location con la fila bloqueada; se acepta por el volumen.
export function crearIniciarBusquedaProgramados({ uow, iniciarBusqueda, notificador, eventos, reloj }) {
  return async function iniciarBusquedaProgramados() {
    const ahora = reloj.ahora();
    const { procesados, sinChoferes } = await uow.ejecutar(async ({ viajes, ofertas }) => {
      // SKIP LOCKED: un viaje que otro está cancelando se deja para el próximo ciclo.
      const pendientes = await viajes.bloquearProgramadosParaBuscar({ ahora, limite: VIAJES_POR_CICLO });
      const agotados = [];
      for (const viaje of pendientes) {
        viaje.registrarInicioDeBusqueda({ ahora });
        const iniciales = await iniciarBusqueda({ viaje, ahora });
        if (iniciales.length === 0) viaje.marcarSinChoferes({ ahora });
        const guardado = await viajes.guardar(viaje);
        for (const oferta of iniciales) await ofertas.crear(oferta);
        if (iniciales.length === 0) agotados.push(guardado);
      }
      return { procesados: pendientes.length, sinChoferes: agotados };
    });

    for (const viaje of sinChoferes) {
      eventos.publicar(viaje.id, eventoDeEstado(viaje));
      await notificador.notificar({ usuarioId: viaje.pasajeroId, viajeId: viaje.id, ...avisoSinChoferes(viaje) });
    }
    return procesados;
  };
}
