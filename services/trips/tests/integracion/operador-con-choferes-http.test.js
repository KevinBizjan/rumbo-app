import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import {
  crearCliente, levantarTrips, sembrarChofer, sembrarViaje, tokenDe, ubicarChofer, USUARIOS,
} from '../ayudas.js';

const { pasajeroA, pasajeroB, choferA, operador } = USUARIOS;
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

const listar = (usuario = operador) => cliente.pedir('GET', '/operador/viajes', { token: tokenDe(usuario) });

test('cada viaje abierto trae su chofer con la posición, y los que no tienen chofer traen null', async () => {
  await sembrarChofer(trips.base, { id: choferA.id });
  ubicarChofer(ubicaciones, choferA.id, 3);
  const buscando = await sembrarViaje(trips.base, { pasajeroId: pasajeroA.id });
  const enCurso = await sembrarViaje(trips.base, { pasajeroId: pasajeroB.id, choferId: choferA.id, hasta: 'en_curso' });

  const { estado, cuerpo } = await listar();

  assert.equal(estado, 200);
  const sinChofer = cuerpo.items.find((viaje) => viaje.id === buscando.id);
  const conChofer = cuerpo.items.find((viaje) => viaje.id === enCurso.id);
  assert.equal(sinChofer.chofer, null);
  assert.deepEqual(Object.keys(conChofer.chofer).sort(), ['id', 'modelo', 'nombre', 'patente', 'posicion']);
  assert.equal(conChofer.chofer.id, choferA.id);
  assert.equal(conChofer.chofer.posicion.lng, -58.9867);
  assert.ok(Number.isFinite(Date.parse(conChofer.chofer.posicion.actualizadoEn)));
});

test('con location caído el viaje sigue en la lista con el chofer y la posición en null', async () => {
  await sembrarChofer(trips.base, { id: choferA.id });
  ubicarChofer(ubicaciones, choferA.id);
  await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'en_curso' });
  ubicaciones.caer();

  const { estado, cuerpo } = await listar();

  assert.equal(estado, 200);
  assert.equal(cuerpo.items[0].chofer.id, choferA.id);
  assert.equal(cuerpo.items[0].chofer.posicion, null);
});

test('la respuesta del operador no incluye datos que el seguimiento tampoco muestra', async () => {
  await sembrarChofer(trips.base, { id: choferA.id });
  await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'asignado' });

  const { texto } = await listar();

  assert.doesNotMatch(texto, /habilitado|disponible/);
});
