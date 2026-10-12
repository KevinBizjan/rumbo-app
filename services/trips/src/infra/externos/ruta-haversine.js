import { distanciaEnMetros } from '../../dominio/distancia.js';

const FACTOR_CIRCUITO_URBANO = 1.3;
const VELOCIDAD_URBANA_MS = 30 / 3.6;

export function crearRutaHaversine() {
  return {
    async calcular(origen, destino) {
      const distanciaM = Math.round(distanciaEnMetros(origen, destino) * FACTOR_CIRCUITO_URBANO);
      const duracionS = distanciaM === 0 ? 0 : Math.max(1, Math.round(distanciaM / VELOCIDAD_URBANA_MS));
      return { distanciaM, duracionS };
    },
  };
}
