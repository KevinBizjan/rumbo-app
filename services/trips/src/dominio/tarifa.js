import { DatosInvalidos, ViajeExcedeMaximo } from './errores.js';

export function calcularTarifa(parametros, { distanciaM, duracionS }) {
  exigirNoNegativo(distanciaM, 'distanciaM');
  exigirNoNegativo(duracionS, 'duracionS');
  const componenteKm = Math.round((parametros.porKmCent * distanciaM) / 1000);
  const componenteMin = Math.round((parametros.porMinCent * duracionS) / 60);
  return Math.max(parametros.minimaCent, parametros.baseCent + componenteKm + componenteMin);
}

export function validarDistanciaMaxima(parametros, distanciaM) {
  if (distanciaM > parametros.distanciaMaxM) throw new ViajeExcedeMaximo();
}

function exigirNoNegativo(valor, nombre) {
  if (!Number.isFinite(valor) || valor < 0) throw new DatosInvalidos(`${nombre} debe ser un número no negativo`);
}
