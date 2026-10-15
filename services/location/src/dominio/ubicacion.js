import { DatosInvalidos } from './errores.js';

export function crearUbicacion({ lat, lng }) {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new DatosInvalidos('La latitud debe estar entre -90 y 90');
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) throw new DatosInvalidos('La longitud debe estar entre -180 y 180');
  return { lat, lng };
}

export function estaVigente(registradoEn, ahora, ttlS) {
  return ahora.getTime() - registradoEn.getTime() <= ttlS * 1000;
}
