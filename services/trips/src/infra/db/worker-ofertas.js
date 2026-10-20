import { setTimeout as esperar } from 'node:timers/promises';

export function crearWorkerOfertas({ procesar, intervaloMs, logger }) {
  const detenido = new AbortController();
  let ciclos = Promise.resolve();

  async function correr() {
    while (!detenido.signal.aborted) {
      try {
        const viajes = await procesar();
        if (viajes > 0) logger.info('Ofertas vencidas procesadas', { viajes });
      } catch (error) {
        logger.error('Falló un ciclo del worker de ofertas', { error });
      }
      // Abortar la espera es la forma de detener el worker sin esperar al próximo ciclo.
      await esperar(intervaloMs, undefined, { signal: detenido.signal }).catch(() => {});
    }
  }

  return {
    iniciar() {
      ciclos = correr();
    },

    async detener() {
      detenido.abort();
      await ciclos;
    },
  };
}
