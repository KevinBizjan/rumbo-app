import { distanciaEnMetros } from './distancia.js';
import { DatosInvalidos } from './errores.js';

export function validarZona({ nombre, centro, radioM, activa }) {
  if (typeof nombre !== 'string' || nombre.trim() === '') throw new DatosInvalidos('nombre es obligatorio');
  const coordenadaValida = (valor, limite) => Number.isFinite(valor) && Math.abs(valor) <= limite;
  if (!coordenadaValida(centro?.lat, 90) || !coordenadaValida(centro?.lng, 180)) {
    throw new DatosInvalidos('El centro de la zona tiene coordenadas fuera de rango');
  }
  if (!Number.isSafeInteger(radioM) || radioM <= 0) throw new DatosInvalidos('radioM debe ser un entero mayor que cero');
  if (typeof activa !== 'boolean') throw new DatosInvalidos('activa debe ser verdadero o falso');
}

export function contiene(zona, punto) {
  return distanciaEnMetros(zona.centro, punto) <= zona.radioM;
}

export function algunaContiene(zonas, punto) {
  return zonas.some((zona) => zona.activa && contiene(zona, punto));
}
