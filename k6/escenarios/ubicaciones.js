import { check } from 'k6';
import exec from 'k6/execution';
import { leerConfig } from '../config.js';
import { escenarioDeTasa, umbralesDeTasa } from '../lib/escalones.js';
import { puntoCerca } from '../lib/geografia.js';
import { enviar, ESPERADOS_DE_TASA, etiquetaDelEscalon, pedido, registrarDeTasa } from '../lib/peticiones.js';
import { armarResumen } from '../lib/resumen.js';
import { iniciarSesiones } from '../lib/sesion.js';

const config = leerConfig(__ENV);
const { tasa } = config;

export const options = {
  scenarios: { ubicaciones: escenarioDeTasa(tasa, 'informarUbicacion') },
  thresholds: umbralesDeTasa(tasa.escalones, tasa.umbrales, config.perfil === 'estres'),
  setupTimeout: '5m',
};

export function setup() {
  return iniciarSesiones(config.urls.identity, 'chofer', tasa.usuarios).map(({ token }) => token);
}

export function informarUbicacion(tokens) {
  const token = tokens[exec.scenario.iterationInTest % tokens.length];
  const { etiquetas, avanceS } = etiquetaDelEscalon(tasa.escalones);
  const respuesta = enviar(pedido('POST', `${config.urls.location}/ubicaciones`, { token, cuerpo: puntoCerca(Math.random), etiquetas, esperados: ESPERADOS_DE_TASA }));
  registrarDeTasa(respuesta, etiquetas, avanceS);
  check(respuesta, { 'la ubicación responde 202 o 429': (r) => r.status === 202 || r.status === 429 });
}

export function handleSummary(datos) {
  return armarResumen(datos, { escenario: 'ubicaciones', perfil: config.perfil, destino: config.destino, escalones: tasa.escalones });
}
