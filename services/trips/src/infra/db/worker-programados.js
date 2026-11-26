import { crearWorkerPeriodico } from './worker-periodico.js';

export function crearWorkerProgramados({ procesar, intervaloMs, logger }) {
  return crearWorkerPeriodico({ nombre: 'programados', mensaje: 'Búsquedas de viajes programados iniciadas', procesar, intervaloMs, logger });
}
