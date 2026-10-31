import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { CENTRO, crearCliente, levantarTrips, tokenDe, USUARIOS } from '../ayudas.js';

const { pasajeroA, pasajeroB, choferA, operador, admin } = USUARIOS;
const LIMITE_DE_CONSULTAS = 60;
let trips;
let cliente;

before(async () => {
  trips = await levantarTrips();
  cliente = crearCliente(trips.url);
  await trips.reiniciar();
});

after(() => trips.cerrar());

const consulta = (parametros, usuario = pasajeroA) => cliente.pedir('GET', `/choferes/cercanos?${parametros}`, { token: tokenDe(usuario) });
const valida = `lat=${CENTRO.lat}&lng=${CENTRO.lng}`;

test('sin sesión las dos consultas responden 401', async () => {
  assert.equal((await cliente.pedir('GET', '/zonas')).estado, 401);
  assert.equal((await cliente.pedir('GET', `/choferes/cercanos?${valida}`)).estado, 401);
});

test('los choferes cercanos son solo para el pasajero: chofer, operador y administrador reciben 403', async () => {
  for (const usuario of [choferA, operador, admin]) {
    assert.equal((await consulta(valida, usuario)).estado, 403, usuario.rol);
  }
});

test('las coordenadas faltantes, vacías, fuera de rango o que no son números responden 400', async () => {
  const invalidas = [
    '', 'lat=-27.4', 'lng=-58.9', 'lat=&lng=-58.9', 'lat=-27.4&lng=',
    'lat=91&lng=-58.9', 'lat=-91&lng=-58.9', 'lat=-27.4&lng=181', 'lat=-27.4&lng=-181',
    'lat=abc&lng=-58.9', 'lat=NaN&lng=-58.9', 'lat=Infinity&lng=-58.9', 'lat=-27.4&lng=1e999',
  ];
  for (const parametros of invalidas) {
    const respuesta = await consulta(parametros);
    assert.equal(respuesta.estado, 400, parametros);
    assert.equal(respuesta.cuerpo.error.codigo, 'VALIDACION_FALLIDA', parametros);
  }
});

test('un parámetro de más responde 400', async () => {
  assert.equal((await consulta(`${valida}&radioM=50000`)).estado, 400);
  assert.equal((await consulta(`${valida}&limite=1000`)).estado, 400);
});

test('los valores límite exactos se aceptan', async () => {
  assert.equal((await consulta('lat=90&lng=180')).estado, 200);
  assert.equal((await consulta('lat=-90&lng=-180')).estado, 200);
});

test('la consulta 61 de un pasajero en un minuto responde 429 con los encabezados de límite', async () => {
  for (let pedido = 1; pedido <= LIMITE_DE_CONSULTAS; pedido++) {
    assert.equal((await consulta(valida, pasajeroB)).estado, 200, `consulta ${pedido}`);
  }
  const excedida = await consulta(valida, pasajeroB);

  assert.equal(excedida.estado, 429);
  assert.equal(excedida.cuerpo.error.codigo, 'LIMITE_EXCEDIDO');
  assert.ok(Number(excedida.encabezados.get('retry-after')) > 0);
  assert.ok(excedida.encabezados.get('ratelimit-limit'));
});

test('el límite de un pasajero no afecta a otro', async () => {
  assert.equal((await consulta(valida, pasajeroA)).estado, 200);
});
