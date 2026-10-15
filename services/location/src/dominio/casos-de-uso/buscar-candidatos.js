import { DatosInvalidos } from '../errores.js';
import { crearUbicacion } from '../ubicacion.js';

export function crearBuscarCandidatos({ ubicaciones, reloj }) {
  return async function buscarCandidatos({ lat, lng, radioM, limite }) {
    const origen = crearUbicacion({ lat, lng });
    if (!Number.isFinite(radioM) || radioM <= 0) throw new DatosInvalidos('El radio debe ser un número positivo');
    if (!Number.isInteger(limite) || limite <= 0) throw new DatosInvalidos('El límite debe ser un entero positivo');

    const cercanos = await ubicaciones.cercanos({ ...origen, radioM, limite, ahora: reloj.ahora() });
    return cercanos.map(({ choferId, distanciaM }) => ({ choferId, distanciaM: Math.round(distanciaM) }));
  };
}
