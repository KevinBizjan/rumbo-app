const UN_DIA_MS = 86_400_000;

export function crearPurgaDiaria({ purgar, logger, intervaloMs = UN_DIA_MS }) {
  let temporizador;

  async function ejecutar() {
    try {
      const eliminados = await purgar();
      logger.info('Historial purgado', { eliminados });
    } catch (error) {
      logger.error('Falló la purga del historial', { error });
    }
  }

  return {
    ejecutar,

    iniciar() {
      temporizador = setInterval(ejecutar, intervaloMs);
    },

    detener() {
      clearInterval(temporizador);
    },
  };
}
