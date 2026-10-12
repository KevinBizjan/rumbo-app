import { FueraDeZona, OrigenIgualDestino } from '../errores.js';
import { calcularTarifa, validarDistanciaMaxima } from '../tarifa.js';
import { algunaContiene } from '../zona.js';

export function crearEstimarViaje({ zonas, parametros, ruta }) {
  return async function estimarViaje({ origen, destino }) {
    const { distanciaM, duracionS } = await ruta.calcular(origen, destino);
    if (distanciaM === 0) throw new OrigenIgualDestino();
    if (!algunaContiene(await zonas.listarActivas(), origen)) throw new FueraDeZona();
    const tarifa = await parametros.obtener();
    validarDistanciaMaxima(tarifa, distanciaM);
    return { distanciaM, duracionS, precioEstimadoCent: calcularTarifa(tarifa, { distanciaM, duracionS }) };
  };
}
