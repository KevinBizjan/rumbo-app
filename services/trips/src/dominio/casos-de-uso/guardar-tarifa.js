import { validarParametros } from '../tarifa.js';

export function crearGuardarTarifa({ parametros }) {
  return async function guardarTarifa({ baseCent, porKmCent, porMinCent, minimaCent, distanciaMaxM }) {
    const nuevos = { baseCent, porKmCent, porMinCent, minimaCent, distanciaMaxM };
    validarParametros(nuevos);
    return parametros.guardar(nuevos);
  };
}
