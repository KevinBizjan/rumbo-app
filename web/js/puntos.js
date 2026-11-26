import { campo, el } from './ui.js';

export const CENTRO = { lat: -27.4512, lng: -58.9867 };
export const DESTINO_DE_PRUEBA = { lat: -27.465, lng: -58.97 };

export const LUGARES = [
  { id: 'centro', nombre: 'Centro de la zona', nortM: 0, esteM: 0 },
  { id: 'sudeste', nombre: 'Sudeste, a 2 km del centro', nortM: -1500, esteM: 1650 },
  { id: 'norte', nombre: 'Norte, a 2 km del centro', nortM: 2000, esteM: 0 },
  { id: 'oeste', nombre: 'Oeste, a 3 km del centro', nortM: 0, esteM: -3000 },
  { id: 'fuera', nombre: 'Fuera de la zona, a 30 km al norte', nortM: 30000, esteM: 0 },
  { id: 'lejos', nombre: 'Muy lejos, a 60 km al norte', nortM: 60000, esteM: 0 },
];

const OTRO_PUNTO = 'otro';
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

function puntoDelLugar(id) {
  return desplazar(CENTRO, LUGARES.find((lugar) => lugar.id === id));
}

export function entradaDePunto(etiqueta, lugarInicial, alElegir = () => undefined) {
  const inicial = puntoDelLugar(lugarInicial);
  const lat = campo(`${etiqueta}: latitud`, { type: 'number', step: 'any', value: inicial.lat.toFixed(6) });
  const lng = campo(`${etiqueta}: longitud`, { type: 'number', step: 'any', value: inicial.lng.toFixed(6) });
  const selector = el('select', {},
    ...LUGARES.map((lugar) => el('option', { value: lugar.id }, lugar.nombre)),
    el('option', { value: OTRO_PUNTO }, 'Otro punto (ver coordenadas)'));
  selector.value = lugarInicial;

  function ponerCoordenadas(punto) {
    lat.entrada.value = punto.lat.toFixed(6);
    lng.entrada.value = punto.lng.toFixed(6);
  }

  selector.addEventListener('change', () => {
    if (selector.value === OTRO_PUNTO) return;
    ponerCoordenadas(puntoDelLugar(selector.value));
    alElegir();
  });
  for (const { entrada } of [lat, lng]) entrada.addEventListener('input', () => { selector.value = OTRO_PUNTO; });

  return {
    lugar: el('label', {}, etiqueta, selector),
    coordenadas: el('div', { class: 'fila' }, lat.fila, lng.fila),
    leer: () => ({ lat: Number(lat.entrada.value), lng: Number(lng.entrada.value) }),
    escribir(punto) {
      ponerCoordenadas(punto);
      selector.value = OTRO_PUNTO;
    },
  };
}

export function formularioDePuntos() {
  const origen = entradaDePunto('Origen', 'centro');
  const destino = entradaDePunto('Destino', 'sudeste');
  return {
    elemento: el('div', {},
      el('div', { class: 'fila' }, origen.lugar, destino.lugar),
      el('details', {}, el('summary', {}, 'Coordenadas exactas'), origen.coordenadas, destino.coordenadas)),
    leer: () => ({ origen: origen.leer(), destino: destino.leer() }),
  };
}
