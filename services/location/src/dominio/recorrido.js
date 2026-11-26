import { distanciaEnMetros } from './distancia.js';

export function distanciaDelRecorrido(puntos) {
  let total = 0;
  for (let i = 1; i < puntos.length; i++) total += distanciaEnMetros(puntos[i - 1], puntos[i]);
  return total;
}
