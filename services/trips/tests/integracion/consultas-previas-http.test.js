import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { crearRepositorioZonasPg } from '../../src/infra/db/repositorio-zonas-pg.js';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import {
  CENTRO, crearCliente, levantarTrips, sembrarChofer, sembrarViaje, tokenDe, ubicarChofer, USUARIOS, ZONA,
} from '../ayudas.js';

const { pasajeroA, choferA, choferB } = USUARIOS;
const CHOFER_LIBRE = '00000000-0000-4000-8000-000000000023';
const CHOFER_OCUPADO = '00000000-0000-4000-8000-000000000024';
const CHOFER_NO_DISPONIBLE = '00000000-0000-4000-8000-000000000025';
const ubicaciones = crearClienteUbicacionesMemoria();
let trips;
let cliente;

before(async () => {
  trips = await levantarTrips({ externos: { ubicaciones } });
  cliente = crearCliente(trips.url);
});

beforeEach(async () => {
  ubicaciones.recuperar();
  await trips.reiniciar();
});

after(() => trips.cerrar());

const cercanos = (usuario = pasajeroA, punto = CENTRO) => cliente.pedir('GET', `/choferes/cercanos?lat=${punto.lat}&lng=${punto.lng}`, { token: tokenDe(usuario) });

test('GET /zonas devuelve las zonas activas con centro y radio, sin el campo activa', async () => {
  const respuesta = await cliente.pedir('GET', '/zonas', { token: tokenDe(pasajeroA) });

  assert.equal(respuesta.estado, 200);
  assert.deepEqual(respuesta.cuerpo, { items: [{ id: ZONA.id, nombre: ZONA.nombre, centro: ZONA.centro, radioM: ZONA.radioM }] });
});

test('GET /zonas no incluye las zonas desactivadas', async () => {
  await crearRepositorioZonasPg(trips.base).guardar({ ...ZONA, id: '00000000-0000-4000-8000-000000000102', nombre: 'Vieja', activa: false });

  const respuesta = await cliente.pedir('GET', '/zonas', { token: tokenDe(pasajeroA) });

  assert.deepEqual(respuesta.cuerpo.items.map((zona) => zona.nombre), [ZONA.nombre]);
});

test('GET /choferes/cercanos devuelve solo la posición de los choferes disponibles, sin su identidad', async () => {
  await sembrarChofer(trips.base, { id: choferA.id, disponible: true });
  ubicarChofer(ubicaciones, choferA.id, 2);

  const respuesta = await cercanos();

  assert.equal(respuesta.estado, 200);
  assert.equal(respuesta.cuerpo.radioM, trips.config.radioBusquedaM);
  assert.equal(respuesta.cuerpo.items.length, 1);
  assert.deepEqual(Object.keys(respuesta.cuerpo.items[0]).sort(), ['lat', 'lng']);
  assert.ok(!respuesta.texto.includes(choferA.id));
});

test('GET /choferes/cercanos deja afuera a los no habilitados, los no disponibles y los que ya están en un viaje', async () => {
  await sembrarChofer(trips.base, { id: choferA.id, disponible: true });
  await sembrarChofer(trips.base, { id: choferB.id, disponible: true, habilitado: false });
  await sembrarChofer(trips.base, { id: CHOFER_LIBRE, disponible: true });
  await sembrarChofer(trips.base, { id: CHOFER_OCUPADO, disponible: true });
  await sembrarChofer(trips.base, { id: CHOFER_NO_DISPONIBLE, disponible: false });
  for (const id of [choferA.id, choferB.id, CHOFER_LIBRE, CHOFER_OCUPADO, CHOFER_NO_DISPONIBLE]) ubicarChofer(ubicaciones, id);
  await sembrarViaje(trips.base, { choferId: CHOFER_OCUPADO, hasta: 'en_curso' });

  const respuesta = await cercanos();

  assert.equal(respuesta.cuerpo.items.length, 2);
});

test('GET /choferes/cercanos sin choferes cerca devuelve una lista vacía', async () => {
  const respuesta = await cercanos();

  assert.equal(respuesta.estado, 200);
  assert.deepEqual(respuesta.cuerpo.items, []);
});

test('GET /choferes/cercanos con location caído devuelve una lista vacía y no falla', async () => {
  await sembrarChofer(trips.base, { id: choferA.id, disponible: true });
  ubicarChofer(ubicaciones, choferA.id);
  ubicaciones.caer();

  const respuesta = await cercanos();

  assert.equal(respuesta.estado, 200);
  assert.deepEqual(respuesta.cuerpo.items, []);
});
