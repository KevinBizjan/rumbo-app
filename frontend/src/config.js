const host = globalThis.location?.hostname ?? 'localhost';
const entorno = import.meta.env ?? {};
// En el despliegue, el contenedor del front escribe config-entorno.js al arrancar: así la misma imagen sirve para cada entorno.
const ejecucion = globalThis.__RUMBO__ ?? {};

export const config = {
  identity: entorno.VITE_URL_IDENTITY ?? `http://${host}:3001`,
  trips: entorno.VITE_URL_TRIPS ?? `http://${host}:3002`,
  location: entorno.VITE_URL_LOCATION ?? `http://${host}:3003`,
  modoDemo: ejecucion.modoDemo ?? entorno.VITE_MODO_DEMO !== 'false',
  urlGrafana: ejecucion.urlGrafana ?? entorno.VITE_URL_GRAFANA ?? '',
  urlTeselas: ejecucion.urlTeselas ?? entorno.VITE_URL_TESELAS ?? 'https://tile.openstreetmap.org',
};
