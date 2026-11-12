import { check } from 'k6';
import exec from 'k6/execution';
import { leerConfig } from '../config.js';
import { escenarioDeTasa, umbralesDeTasa } from '../lib/escalones.js';
import { viajeAleatorio } from '../lib/geografia.js';
import { enviar, ESPERADOS_DE_TASA, etiquetaDelEscalon, pedido, registrarDeTasa } from '../lib/peticiones.js';
import { armarResumen } from '../lib/resumen.js';
import { iniciarSesiones } from '../lib/sesion.js';

const config = leerConfig(__ENV);
const { tasa } = config;

export const options = {
  scenarios: { estimaciones: escenarioDeTasa(tasa, 'estimar') },
  thresholds: umbralesDeTasa(tasa.escalones, tasa.umbrales, config.perfil === 'estres'),
  setupTimeout: '5m',
};

export function setup() {
  return iniciarSesiones(config.urls.identity, 'pasajero', tasa.usuarios).map(({ token }) => token);
}

export function estimar(tokens) {
  const token = tokens[exec.scenario.iterationInTest % tokens.length];
  const { etiquetas, avanceS } = etiquetaDelEscalon(tasa.escalones);
  const respuesta = enviar(pedido('POST', `${config.urls.trips}/viajes/estimacion`, { token, cuerpo: viajeAleatorio(Math.random), etiquetas, esperados: ESPERADOS_DE_TASA }));
  registrarDeTasa(respuesta, etiquetas, avanceS);
  check(respuesta, { 'la estimación responde 200 o 429': (r) => r.status === 200 || r.status === 429 });
}

export function handleSummary(datos) {
  return armarResumen(datos, { escenario: 'estimaciones', perfil: config.perfil, destino: config.destino, escalones: tasa.escalones });
}
