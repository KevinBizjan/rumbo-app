const host = globalThis.location?.hostname ?? 'localhost';

export const config = {
  identity: `http://${host}:3001`,
  trips: `http://${host}:3002`,
  location: `http://${host}:3003`,
  web: globalThis.location?.origin ?? `http://${host}:8080`,
  MODO_DEMO: true,
  GRAFANA_URL: '',
};
