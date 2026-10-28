import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import { crearServidor } from '@rumbo/shared/servidor.js';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import {
  crearCliente, esperarHasta, levantarTrips, sembrarChofer, sembrarViaje, tokenDe, ubicarChofer, USUARIOS,
} from '../ayudas.js';
import { conectarStream } from '../ayudas-sse.js';

const { pasajeroA, pasajeroB, choferA, choferB, operador, admin } = USUARIOS;
const ubicaciones = crearClienteUbicacionesMemoria();
let trips;
let cliente;
let viaje;
const abiertos = [];

async function conectar(usuario, id = viaje.id, opciones) {
  const stream = await conectarStream(trips.url, `/viajes/${id}/eventos`, tokenDe(usuario), opciones);
  abiertos.push(stream);
  return stream;
}

async function sembrar() {
  await trips.reiniciar();
  await sembrarChofer(trips.base, { id: choferA.id });
  await sembrarChofer(trips.base, { id: choferB.id });
  viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'asignado' });
}

before(async () => {
  trips = await levantarTrips({ externos: { ubicaciones }, variables: { SEGUIMIENTO_INTERVALO_S: '1' } });
  cliente = crearCliente(trips.url);
});

beforeEach(sembrar);

afterEach(async () => {
  await Promise.all(abiertos.splice(0).map((stream) => stream.cerrar()));
});

after(() => trips.cerrar());

test('al conectar llega primero el snapshot del estado actual, con la versión como id', async () => {
  const stream = await conectar(pasajeroA);

  assert.equal(stream.estado, 200);
  assert.match(stream.encabezados.get('content-type'), /^text\/event-stream/);
  assert.match(stream.encabezados.get('cache-control'), /no-cache/);
  await stream.esperar((eventos) => eventos.length >= 1);
  const [primero] = stream.eventos;
  const { rows: [fila] } = await trips.base.query('SELECT version FROM viajes WHERE id = $1', [viaje.id]);
  assert.equal(primero.tipo, 'estado');
  assert.equal(primero.id, String(fila.version));
  assert.deepEqual(Object.keys(primero.datos).sort(), ['actualizadoEn', 'choferId', 'estado', 'version', 'viajeId']);
  assert.deepEqual(
    [primero.datos.viajeId, primero.datos.estado, primero.datos.choferId, primero.datos.version],
    [viaje.id, 'asignado', choferA.id, fila.version],
  );
});

test('el chofer asignado también recibe el snapshot', async () => {
  const stream = await conectar(choferA);

  await stream.esperar((eventos) => eventos.length >= 1);

  assert.equal(stream.estados()[0].estado, 'asignado');
});

test('una transición posterior llega por el stream, con la versión creciente y sin repetidos', async () => {
  const stream = await conectar(pasajeroA);
  await stream.esperar((eventos) => eventos.length >= 1);

  await cliente.pedir('POST', `/viajes/${viaje.id}/en-camino`, { token: tokenDe(choferA) });
  await stream.esperar(() => stream.estados().length >= 2);
  await cliente.pedir('POST', `/viajes/${viaje.id}/iniciar`, { token: tokenDe(choferA) });
  await stream.esperar(() => stream.estados().length >= 3);

  const estados = stream.estados();
  assert.deepEqual(estados.map((e) => e.estado), ['asignado', 'chofer_en_camino', 'en_curso']);
  const versiones = estados.map((e) => e.version);
  assert.deepEqual(versiones, [...versiones].sort((a, b) => a - b));
  assert.equal(new Set(versiones).size, 3);
});

test('una segunda conexión, como una reconexión, recibe de nuevo el estado actual aunque haya pasado algo mientras estaba caída', async () => {
  const primera = await conectar(pasajeroA);
  await primera.esperar((eventos) => eventos.length >= 1);
  await primera.cerrar();

  await cliente.pedir('POST', `/viajes/${viaje.id}/en-camino`, { token: tokenDe(choferA) });
  const segunda = await conectar(pasajeroA, viaje.id, { encabezados: { 'Last-Event-ID': '1' } });
  await segunda.esperar((eventos) => eventos.length >= 1);

  const [snapshot] = segunda.estados();
  assert.equal(snapshot.estado, 'chofer_en_camino');
  const { rows: [fila] } = await trips.base.query('SELECT version FROM viajes WHERE id = $1', [viaje.id]);
  assert.equal(snapshot.version, fila.version);
});

test('al cancelarse el viaje el stream recibe el último estado y se cierra', async () => {
  const stream = await conectar(pasajeroA);
  await stream.esperar((eventos) => eventos.length >= 1);

  await cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: tokenDe(pasajeroA), cuerpo: {} });
  await stream.esperarCierre();

  assert.deepEqual(stream.estados().map((e) => e.estado), ['asignado', 'cancelado_pasajero']);
});

test('al finalizarse el viaje el stream del chofer también se cierra con el estado final', async () => {
  await cliente.pedir('POST', `/viajes/${viaje.id}/en-camino`, { token: tokenDe(choferA) });
  await cliente.pedir('POST', `/viajes/${viaje.id}/iniciar`, { token: tokenDe(choferA) });
  const stream = await conectar(choferA);
  await stream.esperar((eventos) => eventos.length >= 1);

  await cliente.pedir('POST', `/viajes/${viaje.id}/finalizar`, { token: tokenDe(choferA) });
  await stream.esperarCierre();

  assert.deepEqual(stream.estados().map((e) => e.estado), ['en_curso', 'finalizado']);
});

test('conectarse a un viaje que ya terminó entrega el estado final y cierra', async () => {
  await cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: tokenDe(choferA), cuerpo: { motivo: 'prueba' } });

  const stream = await conectar(pasajeroA);
  await stream.esperarCierre();

  assert.deepEqual(stream.estados().map((e) => e.estado), ['cancelado_chofer']);
});

test('mientras el viaje está activo llega la posición del chofer cada SEGUIMIENTO_INTERVALO_S', async () => {
  ubicarChofer(ubicaciones, choferA.id);
  const stream = await conectar(pasajeroA);

  await stream.esperar(() => stream.posiciones().length >= 2, { limiteMs: 5000 });

  const [posicion] = stream.posiciones();
  assert.deepEqual(Object.keys(posicion).sort(), ['actualizadoEn', 'lat', 'lng'], 'solo coordenadas y hora: sin ids ni datos del viaje');
  assert.ok(Number.isFinite(posicion.lat) && Number.isFinite(posicion.lng));
});

test('si location no tiene posición, el stream sigue abierto y no manda posiciones', async () => {
  const sinPosicion = await sembrarViaje(trips.base, { pasajeroId: pasajeroB.id, choferId: choferB.id, hasta: 'asignado' });
  const stream = await conectar(pasajeroB, sinPosicion.id);
  await stream.esperar((eventos) => eventos.length >= 1);

  await new Promise((resolve) => setTimeout(resolve, 2500));

  assert.equal(stream.posiciones().length, 0);
  assert.equal(stream.estaCerrado(), false);
});

describe('quién puede abrir el stream', () => {
  test('un pasajero ajeno y un chofer sin relación reciben 404 y nunca un stream', async () => {
    for (const usuario of [pasajeroB, choferB]) {
      const stream = await conectar(usuario);
      assert.equal(stream.estado, 404, usuario.rol);
      assert.equal((await stream.cuerpo()).error.codigo, 'NO_ENCONTRADO');
      assert.deepEqual(stream.eventos, []);
    }
  });

  test('el operador y el administrador no tienen stream: 403', async () => {
    for (const usuario of [operador, admin]) assert.equal((await conectar(usuario)).estado, 403, usuario.rol);
  });

  test('sin token es 401 y con un id mal formado es 400', async () => {
    const sinToken = await fetch(`${trips.url}/viajes/${viaje.id}/eventos`);
    const malFormado = await conectar(pasajeroA, 'no-es-uuid');

    assert.equal(sinToken.status, 401);
    await sinToken.body.cancel();
    assert.equal(malFormado.estado, 400);
  });
});

describe('apagado del servicio', () => {
  test('detener() cierra los streams abiertos y deja terminar el proceso', async () => {
    const salidas = [];
    const logger = { info() {}, warn() {}, error() {} };
    const servidor = crearServidor({
      app: trips.app, puerto: 0, alCerrar: async () => {}, timeoutMs: 5000, logger, salir: (codigo) => salidas.push(codigo),
    });
    const puerto = await servidor.iniciar();
    const stream = await conectarStream(`http://localhost:${puerto}`, `/viajes/${viaje.id}/eventos`, tokenDe(pasajeroA));
    abiertos.push(stream);
    await stream.esperar((eventos) => eventos.length >= 1);

    await servidor.detener();
    await stream.esperarCierre();

    assert.equal(stream.estaCerrado(), true);
    assert.deepEqual(salidas, [0]);
    trips.app.locals.apagando = false;
  });
});

test('cerrar el cliente libera el stream registrado en el servidor y no rompe las transiciones siguientes', async () => {
  const stream = await conectar(pasajeroA);
  await stream.esperar((eventos) => eventos.length >= 1);
  assert.equal(trips.app.locals.streams.size, 1);

  await stream.cerrar();
  await esperarHasta(() => trips.app.locals.streams.size === 0);
  const transicion = await cliente.pedir('POST', `/viajes/${viaje.id}/en-camino`, { token: tokenDe(choferA) });

  assert.equal(transicion.estado, 200);
  assert.equal(stream.estados().length, 1, 'tras cerrar no llegan más eventos');
});

test('el servidor sigue atendiendo mientras hay un stream abierto', async () => {
  const stream = await conectar(pasajeroA);
  await stream.esperar((eventos) => eventos.length >= 1);

  const salud = await fetch(`${trips.url}/health`);

  assert.equal(salud.status, 200);
});
