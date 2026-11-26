import { validarProgramacion } from '../programacion.js';
import { Viaje } from '../viaje.js';

export function crearAgendarViaje({ estimarViaje, uow, reloj, programacion }) {
  return async function agendarViaje({ usuario, origen, destino, programadoPara }) {
    const ahora = reloj.ahora();
    validarProgramacion({ programadoPara, ahora, minAnticipacionMin: programacion.minAnticipacionMin });
    const estimacion = await estimarViaje({ origen, destino });
    const viaje = Viaje.agendar({
      pasajeroId: usuario.id,
      origen,
      destino,
      estimacion,
      programadoPara,
      antelacionMin: programacion.antelacionMin,
      ahora,
    });
    return uow.ejecutar(({ viajes }) => viajes.crear(viaje));
  };
}
