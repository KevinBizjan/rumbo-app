import { eventoDeEstado } from '../eventos.js';
import { avanzarOleadas } from '../oleadas.js';

const VIAJES_POR_CICLO = 50;

export function crearProcesarOfertasVencidas({ uow, notificador, eventos, reloj, ofertaTtlS }) {
  return async function procesarOfertasVencidas() {
    const ahora = reloj.ahora();
    const { procesados, sinChoferes } = await uow.ejecutar(async ({ viajes, ofertas }) => {
      // SKIP LOCKED: un viaje que otro está aceptando o cancelando se deja para el próximo ciclo.
      const vencidos = await viajes.bloquearConOfertasVencidas({ ahora, limite: VIAJES_POR_CICLO });
      const agotados = [];
      for (const viaje of vencidos) {
        const { cambiadas, agotadas } = avanzarOleadas(await ofertas.listarDelViaje(viaje.id), { ahora, ofertaTtlS });
        for (const oferta of cambiadas) await ofertas.guardar(oferta);
        if (!agotadas) continue;
        viaje.marcarSinChoferes({ ahora });
        agotados.push(await viajes.guardar(viaje));
      }
      return { procesados: vencidos.length, sinChoferes: agotados };
    });

    for (const viaje of sinChoferes) {
      eventos.publicar(viaje.id, eventoDeEstado(viaje));
      await notificador.notificar({
        usuarioId: viaje.pasajeroId,
        viajeId: viaje.id,
        tipo: 'sin_choferes_disponibles',
        mensaje: 'No encontramos un chofer disponible para tu viaje',
      });
    }
    return procesados;
  };
}
