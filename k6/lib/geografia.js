// Es el centro de la zona que siembra trips (Resistencia, radio de 15 km).
export const CENTRO_DE_LA_ZONA = { lat: -27.4512, lng: -58.9867 };
const APERTURA_DE_ORIGEN = 0.04;
const APERTURA_DE_DESTINO = 0.1;

export function puntoCerca(azar, apertura = APERTURA_DE_ORIGEN, centro = CENTRO_DE_LA_ZONA) {
  return {
    lat: centro.lat + (azar() * 2 - 1) * apertura,
    lng: centro.lng + (azar() * 2 - 1) * apertura,
  };
}

export function viajeAleatorio(azar) {
  return { origen: puntoCerca(azar), destino: puntoCerca(azar, APERTURA_DE_DESTINO) };
}
