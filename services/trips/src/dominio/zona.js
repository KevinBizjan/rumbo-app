import { distanciaEnMetros } from './distancia.js';

export function contiene(zona, punto) {
  return distanciaEnMetros(zona.centro, punto) <= zona.radioM;
}

export function algunaContiene(zonas, punto) {
  return zonas.some((zona) => zona.activa && contiene(zona, punto));
}
