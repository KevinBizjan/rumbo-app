import { campo, el } from './ui.js';

export const CENTRO = { lat: -27.4512, lng: -58.9867 };
export const DESTINO_DE_PRUEBA = { lat: -27.465, lng: -58.97 };

const METROS_POR_GRADO = 111320;

export function desplazar(punto, { nortM, esteM }) {
  return {
    lat: punto.lat + nortM / METROS_POR_GRADO,
    lng: punto.lng + esteM / (METROS_POR_GRADO * Math.cos((punto.lat * Math.PI) / 180)),
  };
}

export function acercar(desde, hacia, fraccion) {
  return {
    lat: desde.lat + (hacia.lat - desde.lat) * fraccion,
    lng: desde.lng + (hacia.lng - desde.lng) * fraccion,
  };
}

export function formularioDePuntos() {
  const origenLat = campo('Origen lat', { type: 'number', step: 'any', value: CENTRO.lat });
  const origenLng = campo('Origen lng', { type: 'number', step: 'any', value: CENTRO.lng });
  const destinoLat = campo('Destino lat', { type: 'number', step: 'any', value: DESTINO_DE_PRUEBA.lat });
  const destinoLng = campo('Destino lng', { type: 'number', step: 'any', value: DESTINO_DE_PRUEBA.lng });
  return {
    elemento: el('div', { class: 'fila' }, origenLat.fila, origenLng.fila, destinoLat.fila, destinoLng.fila),
    leer: () => ({
      origen: { lat: Number(origenLat.entrada.value), lng: Number(origenLng.entrada.value) },
      destino: { lat: Number(destinoLat.entrada.value), lng: Number(destinoLng.entrada.value) },
    }),
  };
}
