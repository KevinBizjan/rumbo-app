import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { eventoDeEstado } from '../../src/dominio/eventos.js';
import { Viaje } from '../../src/dominio/viaje.js';
import { crearEventosMemoria } from '../../src/infra/memoria/eventos-memoria.js';
import { abrirStreamDeViaje, LATIDO_MS, suscribirConBuffer } from '../../src/infra/http/stream-de-viaje.js';

const AHORA = new Date('2026-10-01T12:00:00.000Z');
const INTERVALO_MS = 3000;
const POSICION = { lat: -27.45, lng: -58.98, actualizadoEn: AHORA };

function resFalso() {
  const res = new EventEmitter();
  Object.assign(res, {
    app: { locals: {} },
    escrito: [],
    writableEnded: false,
    writeHead(estado, cabeceras) {
      res.estado = estado;
      res.cabeceras = cabeceras;
    },
    flushHeaders() {},
    write(texto) {
      res.escrito.push(texto);
      return true;
    },
    end() {
      res.writableEnded = true;
      res.emit('close');
    },
  });
  return res;
}

function viajeEn(estado, { version = 3, choferId = 'chofer-1' } = {}) {
  const viaje = Viaje.solicitar({
    pasajeroId: 'pasajero-1',
    origen: { lat: 0, lng: 0 },
    destino: { lat: 0, lng: 0.01 },
    estimacion: { distanciaM: 1000, duracionS: 120, precioEstimadoCent: 100000 },
    ahora: AHORA,
  });
  return Object.assign(viaje, { id: 'viaje-1', estado, choferId, version });
}

const evento = (estado, version, choferId = 'chofer-1') => eventoDeEstado(viajeEn(estado, { version, choferId }));
const tiposEscritos = (res) => res.escrito.map((texto) => texto.split('\n')[0]);
const lanzarMicrotareas = () => new Promise((resolve) => setImmediate(resolve));

let logger;

beforeEach(() => {
  mock.timers.enable({ apis: ['setInterval'] });
  logger = { advertencias: [], warn(...argumentos) { this.advertencias.push(argumentos); } };
});

afterEach(() => mock.timers.reset());

function abrir({ viaje = viajeEn('asignado'), eventos = crearEventosMemoria(), posicionDe = async () => POSICION } = {}) {
  const res = resFalso();
  const suscripcion = suscribirConBuffer(eventos, viaje.id);
  abrirStreamDeViaje({ res, viaje, suscripcion, posicionDe, intervaloPosicionMs: INTERVALO_MS, logger });
  return { res, eventos };
}

test('abre con las cabeceras de SSE y manda primero el snapshot con la versión como id', () => {
  const { res } = abrir({ viaje: viajeEn('asignado', { version: 7 }) });

  assert.equal(res.estado, 200);
  assert.match(res.cabeceras['Content-Type'], /^text\/event-stream/);
  assert.match(res.cabeceras['Cache-Control'], /no-cache/);
  assert.equal(res.escrito.length, 1);
  assert.match(res.escrito[0], /^event: estado\nid: 7\ndata: \{.*"estado":"asignado".*\}\n\n$/);
  assert.equal(res.app.locals.streams.size, 1);
});

test('manda un latido cada 15 segundos', () => {
  const { res } = abrir();

  mock.timers.tick(LATIDO_MS - 1);
  assert.equal(res.escrito.filter((texto) => texto === ': latido\n\n').length, 0);
  mock.timers.tick(1);
  assert.equal(res.escrito.filter((texto) => texto === ': latido\n\n').length, 1);
  mock.timers.tick(LATIDO_MS);
  assert.equal(res.escrito.filter((texto) => texto === ': latido\n\n').length, 2);
});

test('el latido es un comentario SSE: lo ignoran los lectores y no cuenta como evento', () => {
  assert.equal(LATIDO_MS, 15_000);
  const { res } = abrir();

  mock.timers.tick(LATIDO_MS);

  assert.ok(res.escrito.at(-1).startsWith(':'));
});

test('manda la posición del chofer en cada intervalo mientras el viaje está activo', async () => {
  const consultas = [];
  const { res } = abrir({ posicionDe: async (choferId) => { consultas.push(choferId); return POSICION; } });

  mock.timers.tick(INTERVALO_MS);
  await lanzarMicrotareas();
  mock.timers.tick(INTERVALO_MS);
  await lanzarMicrotareas();

  assert.deepEqual(consultas, ['chofer-1', 'chofer-1']);
  assert.deepEqual(tiposEscritos(res), ['event: estado', 'event: posicion', 'event: posicion']);
  assert.match(res.escrito[1], /^event: posicion\ndata: \{"lat":-27\.45,"lng":-58\.98,"actualizadoEn":"2026-10-01T12:00:00\.000Z"\}\n\n$/);
});

test('un viaje que todavía no tiene chofer no consulta posiciones', async () => {
  const consultas = [];
  abrir({ viaje: viajeEn('solicitado', { choferId: null }), posicionDe: async () => { consultas.push(1); return POSICION; } });

  mock.timers.tick(INTERVALO_MS * 3);
  await lanzarMicrotareas();

  assert.deepEqual(consultas, []);
});

test('sin posición vigente no manda nada y el stream sigue abierto', async () => {
  const { res } = abrir({ posicionDe: async () => null });

  mock.timers.tick(INTERVALO_MS);
  await lanzarMicrotareas();

  assert.deepEqual(tiposEscritos(res), ['event: estado']);
  assert.equal(res.writableEnded, false);
});

test('no solapa consultas de posición si la anterior todavía no respondió', async () => {
  let consultas = 0;
  let liberar;
  const lenta = new Promise((resolve) => { liberar = resolve; });
  abrir({ posicionDe: () => { consultas += 1; return lenta; } });

  mock.timers.tick(INTERVALO_MS);
  mock.timers.tick(INTERVALO_MS);
  mock.timers.tick(INTERVALO_MS);
  liberar(POSICION);
  await lanzarMicrotareas();

  assert.equal(consultas, 1);
});

test('si la consulta de posición falla se registra y el stream sigue vivo', async () => {
  const { res } = abrir({ posicionDe: async () => { throw new Error('location se cayó'); } });

  mock.timers.tick(INTERVALO_MS);
  await lanzarMicrotareas();

  assert.equal(logger.advertencias.length, 1);
  assert.equal(res.writableEnded, false);
  mock.timers.tick(INTERVALO_MS);
  await lanzarMicrotareas();
  assert.equal(logger.advertencias.length, 2);
});

test('envía cada transición con su versión y descarta las repetidas o más viejas', () => {
  const eventos = crearEventosMemoria();
  const { res } = abrir({ viaje: viajeEn('asignado', { version: 3 }), eventos });

  eventos.publicar('viaje-1', evento('chofer_en_camino', 4));
  eventos.publicar('viaje-1', evento('chofer_en_camino', 4));
  eventos.publicar('viaje-1', evento('asignado', 3));
  eventos.publicar('viaje-1', evento('en_curso', 5));

  const estados = res.escrito.map((texto) => JSON.parse(texto.split('data: ')[1]).estado);
  assert.deepEqual(estados, ['asignado', 'chofer_en_camino', 'en_curso']);
  assert.deepEqual(res.escrito.map((texto) => texto.split('\n')[1]), ['id: 3', 'id: 4', 'id: 5']);
});

test('lo publicado entre la suscripción y la apertura no se pierde y no se duplica con el snapshot', () => {
  const eventos = crearEventosMemoria();
  const res = resFalso();
  const suscripcion = suscribirConBuffer(eventos, 'viaje-1');

  eventos.publicar('viaje-1', evento('chofer_en_camino', 4));
  eventos.publicar('viaje-1', evento('asignado', 3));
  abrirStreamDeViaje({
    res, viaje: viajeEn('asignado', { version: 3 }), suscripcion, posicionDe: async () => null, intervaloPosicionMs: INTERVALO_MS, logger,
  });

  const estados = res.escrito.map((texto) => JSON.parse(texto.split('data: ')[1]).estado);
  assert.deepEqual(estados, ['asignado', 'chofer_en_camino']);
});

test('al llegar a un estado terminal manda el último estado, cierra y deja de escribir', async () => {
  const eventos = crearEventosMemoria();
  const { res } = abrir({ eventos });

  eventos.publicar('viaje-1', evento('cancelado_pasajero', 4));
  const escritos = res.escrito.length;
  mock.timers.tick(LATIDO_MS * 2);
  await lanzarMicrotareas();
  eventos.publicar('viaje-1', evento('finalizado', 9));

  assert.equal(res.writableEnded, true);
  assert.equal(res.escrito.length, escritos);
  assert.equal(res.app.locals.streams.size, 0);
  assert.match(res.escrito.at(-1), /"estado":"cancelado_pasajero"/);
});

test('un viaje que ya está terminado al conectar entrega su estado y se cierra enseguida', () => {
  const { res } = abrir({ viaje: viajeEn('finalizado') });

  assert.equal(res.writableEnded, true);
  assert.equal(res.escrito.length, 1);
  assert.match(res.escrito[0], /"estado":"finalizado"/);
});

test('cuando el cliente se desconecta se detienen los temporizadores y se cancela la suscripción', async () => {
  const eventos = crearEventosMemoria();
  const consultas = [];
  const { res } = abrir({ eventos, posicionDe: async (choferId) => { consultas.push(choferId); return POSICION; } });

  res.emit('close');
  mock.timers.tick(LATIDO_MS * 2);
  await lanzarMicrotareas();
  eventos.publicar('viaje-1', evento('chofer_en_camino', 4));

  assert.deepEqual(consultas, []);
  assert.equal(res.escrito.length, 1);
  assert.equal(res.app.locals.streams.size, 0);
});

test('el cierre ordenado del servidor (res.end) también limpia todo', async () => {
  const eventos = crearEventosMemoria();
  const { res } = abrir({ eventos });

  for (const stream of res.app.locals.streams) stream.end();
  mock.timers.tick(LATIDO_MS);
  eventos.publicar('viaje-1', evento('chofer_en_camino', 4));

  assert.equal(res.writableEnded, true);
  assert.equal(res.escrito.length, 1);
});
