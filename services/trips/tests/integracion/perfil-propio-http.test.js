import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { crearCliente, levantarTrips, sembrarChofer, tokenDe, USUARIOS } from '../ayudas.js';

const { choferA, choferB, pasajeroA, admin } = USUARIOS;
let trips;
let cliente;

before(async () => {
  trips = await levantarTrips();
  cliente = crearCliente(trips.url);
});

beforeEach(() => trips.reiniciar());

after(() => trips.cerrar());

const consultar = (usuario = choferA, consulta = '') => cliente.pedir('GET', `/choferes/yo${consulta}`, { token: tokenDe(usuario) });

test('GET /choferes/yo devuelve el perfil con los campos documentados', async () => {
  await sembrarChofer(trips.base, { id: choferA.id, habilitado: true, disponible: true });

  const { estado, cuerpo } = await consultar();

  assert.equal(estado, 200);
  assert.deepEqual(Object.keys(cuerpo).sort(), ['disponible', 'habilitado', 'id', 'modelo', 'nombre', 'patente']);
  assert.equal(cuerpo.id, choferA.id);
  assert.equal(cuerpo.habilitado, true);
  assert.equal(cuerpo.disponible, true);
});

test('GET /choferes/yo refleja que el administrador todavía no lo habilitó', async () => {
  await sembrarChofer(trips.base, { id: choferA.id, habilitado: false });

  const { cuerpo } = await consultar();

  assert.equal(cuerpo.habilitado, false);
});

test('GET /choferes/yo no mezcla a los choferes: cada uno ve el suyo', async () => {
  await sembrarChofer(trips.base, { id: choferA.id });
  await sembrarChofer(trips.base, { id: choferB.id, habilitado: false });

  assert.equal((await consultar(choferA)).cuerpo.id, choferA.id);
  assert.equal((await consultar(choferB)).cuerpo.id, choferB.id);
});

test('GET /choferes/yo responde 404 si todavía no cargó el perfil', async () => {
  const { estado, cuerpo } = await consultar();

  assert.equal(estado, 404);
  assert.equal(cuerpo.error.codigo, 'NO_ENCONTRADO');
});

test('GET /choferes/yo es solo para choferes y sin sesión responde 401', async () => {
  assert.equal((await cliente.pedir('GET', '/choferes/yo')).estado, 401);
  assert.equal((await consultar(pasajeroA)).estado, 403);
  assert.equal((await consultar(admin)).estado, 403);
});

test('GET /choferes/yo rechaza cualquier parámetro', async () => {
  await sembrarChofer(trips.base, { id: choferA.id });

  assert.equal((await consultar(choferA, `?id=${choferB.id}`)).estado, 400);
});
