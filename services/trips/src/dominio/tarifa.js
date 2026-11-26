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

export function validarParametros(parametros) {
  for (const campo of ['baseCent', 'porKmCent', 'porMinCent', 'minimaCent', 'distanciaMaxM']) {
    if (!Number.isSafeInteger(parametros[campo]) || parametros[campo] < 0) {
      throw new DatosInvalidos(`${campo} debe ser un entero no negativo`);
    }
  }
  if (parametros.distanciaMaxM === 0) throw new DatosInvalidos('distanciaMaxM debe ser mayor que cero');
}

function exigirNoNegativo(valor, nombre) {
  if (!Number.isFinite(valor) || valor < 0) throw new DatosInvalidos(`${nombre} debe ser un número no negativo`);
}
