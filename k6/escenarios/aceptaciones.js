import { check } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { CHOFERES_CARRERA, leerConfig, PASAJEROS_CARRERA } from '../config.js';
import { CENTRO_DE_LA_ZONA, puntoCerca } from '../lib/geografia.js';
import { carreraDuracion, carreraValida } from '../lib/metricas.js';
import { claveDeIdempotencia, enviar, ESPERADOS_DE_CARRERA, pedido } from '../lib/peticiones.js';
import { armarResumen, lineasDeCarrera } from '../lib/resumen.js';
import { iniciarSesiones } from '../lib/sesion.js';

const config = leerConfig(__ENV);
const { urls } = config;

// Las ubicaciones vencen a los 15 s (UBICACION_TTL_S): se renuevan antes, sin gastar el límite de 60 por minuto por chofer.
const RENOVAR_UBICACIONES_CADA_MS = 5000;
const VIAJE = { origen: CENTRO_DE_LA_ZONA, destino: { lat: CENTRO_DE_LA_ZONA.lat + 0.03, lng: CENTRO_DE_LA_ZONA.lng + 0.03 } };

// Una sola VU: las carreras son una atrás de otra, porque los diez choferes son los mismos en todas.
export const options = {
  scenarios: {
    aceptaciones: { executor: 'per-vu-iterations', vus: 1, iterations: config.carrera.carreras, maxDuration: '10m', exec: 'competir' },
  },
  thresholds: {
    carrera_valida: [{ threshold: 'rate==1', abortOnFail: true }],
    carrera_duracion: ['p(95)<1000'],
    http_req_failed: ['rate<0.01'],
  },
  setupTimeout: '5m',
};

let ultimaRenovacion = 0;

export function setup() {
  return {
    choferes: iniciarSesiones(urls.identity, 'carrera', CHOFERES_CARRERA),
    pasajeros: iniciarSesiones(urls.identity, 'pasajero', PASAJEROS_CARRERA),
  };
}

function renovarUbicaciones(choferes) {
  if (Date.now() - ultimaRenovacion < RENOVAR_UBICACIONES_CADA_MS) return;
  const respuestas = http.batch(choferes.map(({ token }) => pedido('POST', `${urls.location}/ubicaciones`, { token, cuerpo: puntoCerca(Math.random, 0.01), esperados: ESPERADOS_DE_CARRERA })));
  check(respuestas, { 'todas las ubicaciones responden 202': (lista) => lista.every((r) => r.status === 202) });
  ultimaRenovacion = Date.now();
}

function pedirViaje(pasajero) {
  return enviar(pedido('POST', `${urls.trips}/viajes`, { token: pasajero.token, cuerpo: VIAJE, idempotencia: claveDeIdempotencia(), esperados: ESPERADOS_DE_CARRERA }));
}

function aceptarTodos(choferes, viajeId) {
  const pedidos = choferes.map(({ token }, posicion) => pedido('POST', `${urls.trips}/viajes/${viajeId}/aceptar`, { token, idempotencia: claveDeIdempotencia(`-${posicion}`), esperados: ESPERADOS_DE_CARRERA }));
  const inicio = Date.now();
  const respuestas = http.batch(pedidos);
  carreraDuracion.add(Date.now() - inicio);
  return respuestas;
}

function juzgarCarrera({ choferes, pasajero, viajeId, respuestas }) {
  const posicionGanadora = respuestas.findIndex((r) => r.status === 200);
  const ganadoras = respuestas.filter((r) => r.status === 200).length;
  const perdedoras = respuestas.filter((r) => r.status === 409 && r.body.includes('VIAJE_NO_DISPONIBLE')).length;
  const viaje = enviar(pedido('GET', `${urls.trips}/viajes/${viajeId}`, { token: pasajero.token, esperados: ESPERADOS_DE_CARRERA }));
  const asignadoAlGanador = ganadoras === 1
    && viaje.status === 200
    && viaje.json('estado') === 'asignado'
    && viaje.json('choferId') === choferes[posicionGanadora].id;
  const valida = ganadoras === 1 && perdedoras === choferes.length - 1 && asignadoAlGanador;
  if (!valida) console.error(`Carrera inválida en el viaje ${viajeId}: respuestas ${respuestas.map((r) => r.status).join(',')}; ganadoras ${ganadoras}; perdedoras con 409 VIAJE_NO_DISPONIBLE ${perdedoras}; viaje ${viaje.status} ${viaje.body}`);
  return valida;
}

export function competir({ choferes, pasajeros }) {
  renovarUbicaciones(choferes);
  const pasajero = pasajeros[exec.scenario.iterationInTest % pasajeros.length];
  const solicitud = pedirViaje(pasajero);
  const conOfertas = check(solicitud, { 'el viaje queda solicitado con ofertas': (r) => r.status === 201 && r.json('estado') === 'solicitado' });
  if (!conOfertas) {
    carreraValida.add(false);
    console.error(`El viaje no quedó solicitado: ${solicitud.status} ${solicitud.body}. ¿Corriste node k6/preparar.js y OLEADA_TAMANO vale ${CHOFERES_CARRERA}?`);
    return;
  }
  const viajeId = solicitud.json('id');
  const respuestas = aceptarTodos(choferes, viajeId);
  carreraValida.add(juzgarCarrera({ choferes, pasajero, viajeId, respuestas }));
  const cancelacion = enviar(pedido('POST', `${urls.trips}/viajes/${viajeId}/cancelar`, { token: pasajero.token, cuerpo: {}, idempotencia: claveDeIdempotencia('-cancelar'), esperados: ESPERADOS_DE_CARRERA }));
  check(cancelacion, { 'el pasajero cancela el viaje y libera al chofer': (r) => r.status === 200 });
}

export function handleSummary(datos) {
  return armarResumen(datos, { escenario: 'aceptaciones', perfil: config.perfil, destino: config.destino, extra: lineasDeCarrera(datos.metrics) });
}
