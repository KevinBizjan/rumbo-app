const RADIO_TIERRA_M = 6_371_000;

export const METROS_POR_GRADO = (RADIO_TIERRA_M * Math.PI) / 180;

export function aRadianes(grados) {
  return (grados * Math.PI) / 180;
}

export function distanciaEnMetros(a, b) {
  const deltaLat = aRadianes(b.lat - a.lat);
  const deltaLng = aRadianes(b.lng - a.lng);
  const h = Math.sin(deltaLat / 2) ** 2
    + Math.cos(aRadianes(a.lat)) * Math.cos(aRadianes(b.lat)) * Math.sin(deltaLng / 2) ** 2;
  return 2 * RADIO_TIERRA_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function compararPorDistancia(a, b) {
  if (a.distanciaM !== b.distanciaM) return a.distanciaM - b.distanciaM;
  return a.choferId < b.choferId ? -1 : 1;
}
