const RADIO_TIERRA_M = 6_371_000;

const aRadianes = (grados) => (grados * Math.PI) / 180;

export function distanciaEnMetros(a, b) {
  const deltaLat = aRadianes(b.lat - a.lat);
  const deltaLng = aRadianes(b.lng - a.lng);
  const h = Math.sin(deltaLat / 2) ** 2
    + Math.cos(aRadianes(a.lat)) * Math.cos(aRadianes(b.lat)) * Math.sin(deltaLng / 2) ** 2;
  return 2 * RADIO_TIERRA_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function distanciaAlMasCercano(origen, puntos) {
  if (puntos.length === 0) return null;
  return Math.round(Math.min(...puntos.map((punto) => distanciaEnMetros(origen, punto))));
}

export function dentroDeZona(zonas, punto) {
  return zonas.some((zona) => distanciaEnMetros(zona.centro, punto) <= zona.radioM);
}

export function acercar(desde, hacia, fraccion) {
  return {
    lat: desde.lat + (hacia.lat - desde.lat) * fraccion,
    lng: desde.lng + (hacia.lng - desde.lng) * fraccion,
  };
}

const METROS_POR_GRADO = 111320;

export function desplazar(punto, { nortM, esteM }) {
  return {
    lat: punto.lat + nortM / METROS_POR_GRADO,
    lng: punto.lng + esteM / (METROS_POR_GRADO * Math.cos((punto.lat * Math.PI) / 180)),
  };
}
