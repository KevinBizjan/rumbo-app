// La variante 8c.. del uuid no choca con el seed (8000), ni con el simulador (a000 y b000).
const VARIANTE_DE = { pasajero: '8c01', chofer: '8c02', carrera: '8c03' };

export const CLAVE_DE_CARGA = 'Carga-2026-Rumbo';

export function idDeUsuario(tipo, numero) {
  return `00000000-0000-4000-${VARIANTE_DE[tipo]}-${numero.toString(16).padStart(12, '0')}`;
}

export function emailDeUsuario(tipo, numero) {
  return `carga-${tipo}-${String(numero).padStart(4, '0')}@rumbo.test`;
}

export function patronDeIdsDeCarga(tipo) {
  return `00000000-0000-4000-${VARIANTE_DE[tipo]}-%`;
}

export function numerosDe(cantidad) {
  return Array.from({ length: cantidad }, (_, posicion) => posicion + 1);
}
