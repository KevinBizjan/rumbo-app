import exec from 'k6/execution';
import http from 'k6/http';
import { escalonEnCurso } from './escalones.js';
import { avanceEscalon, errores, limitadas } from './metricas.js';

const LIMITE_EXCEDIDO = 429;
// El 429 es el limitador haciendo su trabajo: se cuenta aparte y no es un error del servicio.
export const ESPERADOS_DE_TASA = http.expectedStatuses({ min: 200, max: 299 }, LIMITE_EXCEDIDO);
export const ESPERADOS_DE_CARRERA = http.expectedStatuses({ min: 200, max: 299 }, 409);

export function pedido(metodo, url, { token, cuerpo, etiquetas, idempotencia, esperados }) {
  const headers = { Authorization: `Bearer ${token}` };
  if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';
  if (idempotencia) headers['Idempotency-Key'] = idempotencia;
  return [metodo, url, cuerpo === undefined ? null : JSON.stringify(cuerpo), { headers, tags: etiquetas, responseCallback: esperados }];
}

export const enviar = (datosDelPedido) => http.request(...datosDelPedido);

export function claveDeIdempotencia(sufijo = '') {
  return `k6-${exec.vu.idInTest}-${exec.scenario.iterationInTest}-${Date.now()}${sufijo}`;
}

export function etiquetaDelEscalon(escalones) {
  const { etiqueta, avanceS } = escalonEnCurso(escalones, Date.now() - exec.scenario.startTime);
  return { etiquetas: { escalon: etiqueta }, avanceS };
}

export function registrarDeTasa(respuesta, etiquetas, avanceS) {
  const limitada = respuesta.status === LIMITE_EXCEDIDO;
  if (limitada) limitadas.add(1, etiquetas);
  errores.add(!limitada && (respuesta.status < 200 || respuesta.status > 299), etiquetas);
  avanceEscalon.add(avanceS, etiquetas);
}
