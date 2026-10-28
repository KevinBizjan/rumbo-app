import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import {
  crearCliente, fecharViaje, levantarTrips, sembrarChofer, sembrarOferta, sembrarViaje, tokenDe, USUARIOS,
} from '../ayudas.js';

const { pasajeroA, pasajeroB, choferA, choferB, operador, admin } = USUARIOS;
const CAMPOS_DEL_VIAJE = [
  'asignadoEn', 'baseTarifaFinal', 'canceladoPor', 'choferId', 'creadoEn', 'destino', 'distanciaEstM', 'distanciaRealM',
  'duracionEstS', 'duracionRealS', 'estado', 'finalizadoEn', 'id', 'motivoCancelacion', 'origen', 'pasajeroId',
  'precioEstimadoCent', 'precioFinalCent', 'programadoPara', 'version',
];
let trips;
let cliente;

before(async () => {
  trips = await levantarTrips();
  cliente = crearCliente(trips.url);
});

beforeEach(async () => {
  await trips.reiniciar();
  await sembrarChofer(trips.base, { id: choferA.id });
  await sembrarChofer(trips.base, { id: choferB.id });
});

after(() => trips.cerrar());

async function sembrarSerie(cantidad, datos = {}) {
  const viajes = [];
  for (let i = 0; i < cantidad; i += 1) {
    const viaje = await sembrarViaje(trips.base, datos);
    await fecharViaje(trips.base, viaje.id, (cantidad - i) * 60);
    viajes.push(viaje);
  }
  return viajes;
}

const historial = (consulta, usuario = pasajeroA) => cliente.pedir('GET', `/viajes${consulta}`, { token: tokenDe(usuario) });
const ids = (respuesta) => respuesta.cuerpo.items.map((viaje) => viaje.id);

test('el pasajero recibe solo sus viajes, del más nuevo al más viejo, con los campos documentados', async () => {
  const propios = await sembrarSerie(3);
  await sembrarSerie(2, { pasajeroId: pasajeroB.id });

  const respuesta = await historial('');

  assert.equal(respuesta.estado, 200);
  assert.deepEqual(ids(respuesta), propios.map((viaje) => viaje.id).reverse());
  assert.equal(respuesta.cuerpo.siguiente, null);
  assert.deepEqual(Object.keys(respuesta.cuerpo.items[0]).sort(), CAMPOS_DEL_VIAJE);
  assert.ok(respuesta.cuerpo.items.every((viaje) => viaje.pasajeroId === pasajeroA.id));
});

test('otro pasajero no ve nada de lo ajeno', async () => {
  await sembrarSerie(3);

  const respuesta = await historial('', pasajeroB);

  assert.deepEqual([respuesta.estado, respuesta.cuerpo.items, respuesta.cuerpo.siguiente], [200, [], null]);
});

test('el chofer ve los viajes que tiene asignados y no los que solo le ofrecieron ni los de otro chofer', async () => {
  const asignado = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'asignado' });
  const soloOfrecido = await sembrarViaje(trips.base, { pasajeroId: pasajeroB.id });
  await sembrarOferta(trips.base, { viajeId: soloOfrecido.id, choferId: choferA.id });
  await sembrarViaje(trips.base, { pasajeroId: pasajeroB.id, choferId: choferB.id, hasta: 'asignado' });

  const propios = await historial('', choferA);
  const ajenos = await historial('', { id: '00000000-0000-4000-8000-000000000029', rol: 'chofer' });

  assert.deepEqual(ids(propios), [asignado.id]);
  assert.deepEqual(ajenos.cuerpo.items, []);
});

test('filtra por estado', async () => {
  const [primero] = await sembrarSerie(2);
  await cliente.pedir('POST', `/viajes/${primero.id}/cancelar`, { token: tokenDe(pasajeroA), cuerpo: {} });

  const cancelados = await historial('?estado=cancelado_pasajero');
  const solicitados = await historial('?estado=solicitado');

  assert.deepEqual(ids(cancelados), [primero.id]);
  assert.equal(solicitados.cuerpo.items.length, 1);
});

test('la paginación por cursor recorre todos los viajes una sola vez y el cursor es opaco', async () => {
  const viajes = await sembrarSerie(5);

  const primera = await historial('?limite=2');
  const segunda = await historial(`?limite=2&desde=${encodeURIComponent(primera.cuerpo.siguiente)}`);
  const tercera = await historial(`?limite=2&desde=${encodeURIComponent(segunda.cuerpo.siguiente)}`);

  assert.deepEqual([primera, segunda, tercera].map((pagina) => pagina.cuerpo.items.length), [2, 2, 1]);
  assert.equal(tercera.cuerpo.siguiente, null);
  assert.deepEqual([...ids(primera), ...ids(segunda), ...ids(tercera)], viajes.map((viaje) => viaje.id).reverse());
  assert.match(primera.cuerpo.siguiente, /^[A-Za-z0-9_-]+$/);
  assert.ok(!primera.cuerpo.siguiente.includes(viajes[0].id));
});

test('un viaje nuevo entre dos pedidos no corre la página siguiente', async () => {
  const viajes = await sembrarSerie(4);
  const primera = await historial('?limite=2');

  await sembrarViaje(trips.base);
  const segunda = await historial(`?limite=2&desde=${encodeURIComponent(primera.cuerpo.siguiente)}`);

  assert.deepEqual(ids(segunda), viajes.map((viaje) => viaje.id).reverse().slice(2));
});

test('el límite por defecto es 20 y el máximo 100', async () => {
  await sembrarSerie(21);

  const porDefecto = await historial('');
  const maximo = await historial('?limite=100');

  assert.equal(porDefecto.cuerpo.items.length, 20);
  assert.notEqual(porDefecto.cuerpo.siguiente, null);
  assert.equal(maximo.cuerpo.items.length, 21);
  assert.equal(maximo.cuerpo.siguiente, null);
});

test('rechaza límites inválidos, estados desconocidos, cursores falsos y parámetros de más', async () => {
  const falso = Buffer.from(JSON.stringify(['no-es-fecha', 'no-es-uuid'])).toString('base64url');
  const consultas = [
    '?limite=0', '?limite=101', '?limite=-3', '?limite=2.5', '?limite=abc', '?limite=', '?limite=1&limite=2',
    '?estado=inventado', '?estado=',
    '?desde=%25%25%25', `?desde=${falso}`, `?desde=${'a'.repeat(300)}`,
    '?choferId=00000000-0000-4000-8000-000000000021', '?__proto__[x]=1', '?constructor[prototype][x]=1',
  ];

  for (const consulta of consultas) {
    const respuesta = await historial(consulta);
    assert.equal(respuesta.estado, 400, consulta);
    assert.equal(respuesta.cuerpo.error.codigo, 'VALIDACION_FALLIDA', consulta);
  }
  assert.equal({}.x, undefined);
});

test('una inyección SQL en el estado o en el cursor no tiene efecto', async () => {
  await sembrarSerie(1);
  const inyeccion = encodeURIComponent("' OR 1=1; DROP TABLE viajes; --");

  const enEstado = await historial(`?estado=${inyeccion}`);
  const enCursor = await historial(`?desde=${inyeccion}`);

  assert.deepEqual([enEstado.estado, enCursor.estado], [400, 400]);
  assert.equal((await historial('')).cuerpo.items.length, 1);
});

test('el operador y el administrador no tienen historial propio: 403', async () => {
  for (const usuario of [operador, admin]) {
    const respuesta = await historial('', usuario);
    assert.equal(respuesta.estado, 403, usuario.rol);
  }
});
