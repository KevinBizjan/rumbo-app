import { NoEncontrado } from '../errores.js';
import { eventoDeEstado } from '../eventos.js';

export function crearMarcarEnCamino({ uow, eventos, reloj }) {
  return async function marcarEnCamino({ usuario, viajeId }) {
    const viaje = await uow.ejecutar(async ({ viajes }) => {
      const actual = await viajes.bloquearPorId(viajeId);
      if (!actual || !actual.esDelChofer(usuario.id)) throw new NoEncontrado();
      actual.marcarEnCamino({ ahora: reloj.ahora() });
      return viajes.guardar(actual);
    });
    eventos.publicar(viaje.id, eventoDeEstado(viaje));
    return viaje;
  };
}
