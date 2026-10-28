import { ChoferOcupado, NoEncontrado, ViajeNoDisponible } from '../errores.js';
import { eventoDeEstado } from '../eventos.js';

export function crearAceptarOferta({ uow, notificador, eventos, reloj, margenMin }) {
  return async function aceptarOferta({ usuario, viajeId }) {
    const viaje = await uow.ejecutar(async ({ viajes, choferes, ofertas }) => {
      // Orden de bloqueo global: primero el viaje y después el chofer. Con el viaje bloqueado nadie más toca sus ofertas.
      const actual = await viajes.bloquearPorId(viajeId);
      if (!actual) throw new NoEncontrado();
      const oferta = await ofertas.buscarPorViajeYChofer(viajeId, usuario.id);
      // Sin oferta el viaje es ajeno para este chofer: se responde igual que si no existiera.
      if (!oferta) throw new NoEncontrado();
      if (!actual.estaBuscandoChofer()) throw new ViajeNoDisponible();

      const ahora = reloj.ahora();
      oferta.aceptar(ahora);
      const chofer = await choferes.bloquearPorId(usuario.id);
      actual.asignar({ chofer, margenMin, ahora });
      const ocupados = await viajes.buscarChoferesOcupados({
        choferIds: [chofer.usuarioId],
        ventana: actual.ventana,
        incluirActivosAhora: actual.programadoPara === null,
      });
      if (ocupados.length > 0) throw new ChoferOcupado();

      const asignado = await viajes.guardar(actual);
      await ofertas.guardar(oferta);
      await ofertas.cancelarAbiertas(viajeId);
      return asignado;
    });
    eventos.publicar(viaje.id, eventoDeEstado(viaje));
    await notificador.notificar({
      usuarioId: viaje.pasajeroId,
      viajeId: viaje.id,
      tipo: 'viaje_asignado',
      mensaje: 'Un chofer aceptó tu viaje',
    });
    return viaje;
  };
}
