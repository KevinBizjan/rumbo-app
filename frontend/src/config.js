const host = globalThis.location?.hostname ?? 'localhost';
const entorno = import.meta.env ?? {};

export const config = {
  identity: entorno.VITE_URL_IDENTITY ?? `http://${host}:3001`,
  trips: entorno.VITE_URL_TRIPS ?? `http://${host}:3002`,
  location: entorno.VITE_URL_LOCATION ?? `http://${host}:3003`,
  modoDemo: entorno.VITE_MODO_DEMO !== 'false',
  urlGrafana: entorno.VITE_URL_GRAFANA ?? '',
};
