import { DatosInvalidos } from '../errores.js';
import { distanciaDelRecorrido } from '../recorrido.js';

export function crearCalcularRecorrido({ ubicaciones }) {
  return async function calcularRecorrido({ choferId, desde, hasta }) {
    if (desde > hasta) throw new DatosInvalidos('"desde" no puede ser posterior a "hasta"');

    const puntos = await ubicaciones.recorrido({ choferId, desde, hasta });
    return { distanciaM: Math.round(distanciaDelRecorrido(puntos)), puntos };
  };
}
