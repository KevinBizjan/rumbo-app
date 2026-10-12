import { EventEmitter } from 'node:events';

export function crearEventosEmitter() {
  const emisor = new EventEmitter();
  emisor.setMaxListeners(0);

  return {
    publicar(viajeId, evento) {
      emisor.emit(viajeId, evento);
    },

    suscribir(viajeId, escuchador) {
      emisor.on(viajeId, escuchador);
      return () => emisor.off(viajeId, escuchador);
    },
  };
}
