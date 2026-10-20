import { NoEncontrado } from '../errores.js';
import { eventoDeEstado } from '../eventos.js';

const MENSAJES = {
  pasajero: 'El pasajero canceló el viaje',
  chofer: 'El chofer canceló el viaje',
  operador: 'El operador canceló el viaje',
};

export function crearCancelarViaje({ uow, notificador, eventos, reloj }) {
  return async function cancelarViaje({ usuario, viajeId, motivo }) {
    const viaje = await uow.ejecutar(async ({ viajes, ofertas }) => {
      const actual = await viajes.bloquearPorId(viajeId);
      if (!actual || !puedeCancelar(usuario, actual)) throw new NoEncontrado();
      actual.cancelar({ actor: usuario.rol, motivo, ahora: reloj.ahora() });
      const cancelado = await viajes.guardar(actual);
      await ofertas.cancelarAbiertas(viajeId);
      return cancelado;
    });
    eventos.publicar(viaje.id, eventoDeEstado(viaje));
    await avisarALosDemas({ notificador, viaje, actor: usuario.rol });
    return viaje;
  };
}

function puedeCancelar(usuario, viaje) {
  if (usuario.rol === 'pasajero') return viaje.esDelPasajero(usuario.id);
  if (usuario.rol === 'chofer') return viaje.esDelChofer(usuario.id);
  return usuario.rol === 'operador';
}

async function avisarALosDemas({ notificador, viaje, actor }) {
  const destinatarios = [];
  if (actor !== 'pasajero') destinatarios.push(viaje.pasajeroId);
  if (actor !== 'chofer' && viaje.choferId) destinatarios.push(viaje.choferId);
  await Promise.all(destinatarios.map((usuarioId) => notificador.notificar({
    usuarioId,
    viajeId: viaje.id,
    tipo: 'viaje_cancelado',
    mensaje: MENSAJES[actor],
  })));
}
