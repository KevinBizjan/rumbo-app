import { setTimeout as esperar } from 'node:timers/promises';

export function crearWorkerOfertas({ procesar, intervaloMs, logger }) {
  let detenido = null;
  let ciclos = Promise.resolve();

  async function correr(senal) {
    while (!senal.aborted) {
      try {
        const viajes = await procesar();
        if (viajes > 0) logger.info('Ofertas vencidas procesadas', { viajes });
      } catch (error) {
        logger.error('Falló un ciclo del worker de ofertas', { error });
      }
      // Abortar la espera es la forma de detener el worker sin esperar al próximo ciclo.
      await esperar(intervaloMs, undefined, { signal: senal }).catch(() => {});
    }
  }

  return {
    iniciar() {
      if (detenido) return;
      detenido = new AbortController();
      ciclos = correr(detenido.signal);
    },

    async detener() {
      detenido?.abort();
      detenido = null;
      await ciclos;
    },
  };
}
