import { crearWorkerPeriodico } from './worker-periodico.js';

export function crearWorkerOfertas({ procesar, intervaloMs, logger }) {
  return crearWorkerPeriodico({ nombre: 'ofertas', mensaje: 'Ofertas vencidas procesadas', procesar, intervaloMs, logger });
}
