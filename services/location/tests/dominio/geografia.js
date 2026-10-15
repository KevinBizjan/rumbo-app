export const AHORA = new Date('2026-10-15T12:00:00.000Z');
export const CENTRO = { lat: -27.4512, lng: -58.9867 };

const METROS_POR_GRADO = (6_371_000 * Math.PI) / 180;

export function desplazar({ lat, lng }, { norteM = 0, esteM = 0 }) {
  return {
    lat: lat + norteM / METROS_POR_GRADO,
    lng: lng + esteM / (METROS_POR_GRADO * Math.cos((lat * Math.PI) / 180)),
  };
}
