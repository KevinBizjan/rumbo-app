import { setTimeout as esperar } from 'node:timers/promises';

// Un ciclo que falla se registra y el worker sigue con el siguiente: un error no lo detiene.
export function crearWorkerPeriodico({ nombre, mensaje, procesar, intervaloMs, logger }) {
  let detenido = null;
  let ciclos = Promise.resolve();

  async function correr(senal) {
    while (!senal.aborted) {
      try {
        const cantidad = await procesar();
        if (cantidad > 0) logger.info(mensaje, { viajes: cantidad });
      } catch (error) {
        logger.error(`Falló un ciclo del worker de ${nombre}`, { error });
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
