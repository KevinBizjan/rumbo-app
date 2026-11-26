import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { after, before, test } from 'node:test';
import { crearCliente, levantarTrips, CENTRO, CERCA, tokenDe, USUARIOS } from '../ayudas.js';

const SEED = path.join(import.meta.dirname, '..', '..', 'scripts', 'seed.js');
const CHOFERES_DE_IDENTITY = [1, 2, 3, 4, 5].map((n) => `00000000-0000-4000-8000-00000000002${n}`);
let trips;

before(async () => {
  trips = await levantarTrips();
  await trips.vaciar();
});

after(() => trips.cerrar());

function correrSeed() {
  return promisify(execFile)(process.execPath, [SEED], {
    env: { ...process.env, TRIPS_DATABASE_URL: process.env.TRIPS_TEST_DATABASE_URL },
  });
}

test('el seed es idempotente y carga la tarifa, la zona y los choferes con los ids de identity', async () => {
  await correrSeed();
  await correrSeed();

  const { rows: choferes } = await trips.base.query('SELECT usuario_id, habilitado, disponible FROM choferes ORDER BY usuario_id');
  assert.deepEqual(choferes.map((fila) => fila.usuario_id), CHOFERES_DE_IDENTITY);
  assert.deepEqual(choferes.map((fila) => fila.habilitado), [true, true, true, true, false]);
  assert.ok(choferes.every((fila) => fila.disponible === false));

  const { rows: parametros } = await trips.base.query('SELECT * FROM parametros_tarifa');
  assert.deepEqual(parametros, [{ id: 1, base_cent: 150000, por_km_cent: 90000, por_min_cent: 15000, minima_cent: 200000, distancia_max_m: 50000 }]);
  const { rows: zonas } = await trips.base.query('SELECT nombre, centro_lat, centro_lng, radio_m, activa FROM zonas');
  assert.deepEqual(zonas, [{ nombre: 'Resistencia', centro_lat: -27.4512, centro_lng: -58.9867, radio_m: 15000, activa: true }]);
});

test('con los datos del seed el pasajero estima y un chofer habilitado se declara disponible', async () => {
  await correrSeed();
  const cliente = crearCliente(trips.url);

  const estimacion = await cliente.pedir('POST', '/viajes/estimacion', {
    token: tokenDe(USUARIOS.pasajeroA),
    cuerpo: { origen: CENTRO, destino: CERCA },
  });
  const habilitado = await cliente.pedir('PUT', '/choferes/yo/disponibilidad', {
    token: tokenDe({ id: CHOFERES_DE_IDENTITY[0], rol: 'chofer' }),
    cuerpo: { disponible: true },
  });
  const sinHabilitar = await cliente.pedir('PUT', '/choferes/yo/disponibilidad', {
    token: tokenDe({ id: CHOFERES_DE_IDENTITY[4], rol: 'chofer' }),
    cuerpo: { disponible: true },
  });

  assert.equal(estimacion.estado, 200);
  assert.equal(habilitado.estado, 200);
  assert.equal(sinHabilitar.estado, 403);
});
