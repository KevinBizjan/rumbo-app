export const CENTRO = { lat: -27.4512, lng: -58.9867 };
export const OTRO_PUNTO = 'otro';

export const LUGARES = [
  { id: 'centro', nombre: 'Centro de la zona', nortM: 0, esteM: 0 },
  { id: 'sudeste', nombre: 'Sudeste, a 2 km del centro', nortM: -1500, esteM: 1650 },
  { id: 'norte', nombre: 'Norte, a 2 km del centro', nortM: 2000, esteM: 0 },
  { id: 'oeste', nombre: 'Oeste, a 3 km del centro', nortM: 0, esteM: -3000 },
  { id: 'fuera', nombre: 'Fuera de la zona, a 30 km al norte', nortM: 30000, esteM: 0 },
  { id: 'lejos', nombre: 'Muy lejos, a 60 km al norte', nortM: 60000, esteM: 0 },
];

const METROS_POR_GRADO = 111320;

export function desplazar(punto, { nortM, esteM }) {
  return {
    lat: punto.lat + nortM / METROS_POR_GRADO,
    lng: punto.lng + esteM / (METROS_POR_GRADO * Math.cos((punto.lat * Math.PI) / 180)),
  };
}

export function puntoDelLugar(id) {
  return desplazar(CENTRO, LUGARES.find((lugar) => lugar.id === id));
}
