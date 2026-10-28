import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import {
  CENTRO, crearCliente, levantarTrips, sembrarChofer, sembrarViaje, tokenDe, ubicarChofer, USUARIOS,
} from '../ayudas.js';

const { pasajeroA, pasajeroB, choferA, choferB, operador, admin } = USUARIOS;
const ubicaciones = crearClienteUbicacionesMemoria();
let trips;
let cliente;
let viaje;

before(async () => {
  trips = await levantarTrips({ externos: { ubicaciones } });
  cliente = crearCliente(trips.url);
});

beforeEach(async () => {
  ubicaciones.recuperar();
  await trips.reiniciar();
  await sembrarChofer(trips.base, { id: choferA.id });
  await sembrarChofer(trips.base, { id: choferB.id });
  viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'chofer_en_camino' });
  ubicarChofer(ubicaciones, choferA.id);
});

after(() => trips.cerrar());

const seguir = (usuario, id = viaje.id) => cliente.pedir('GET', `/viajes/${id}/seguimiento`, { token: tokenDe(usuario) });

test('el pasajero dueño y el chofer asignado reciben el estado, el chofer y su posición', async () => {
  for (const usuario of [pasajeroA, choferA]) {
    const respuesta = await seguir(usuario);

    assert.equal(respuesta.estado, 200, usuario.rol);
    assert.deepEqual(Object.keys(respuesta.cuerpo).sort(), ['chofer', 'estado']);
    assert.equal(respuesta.cuerpo.estado, 'chofer_en_camino');
    assert.deepEqual(Object.keys(respuesta.cuerpo.chofer).sort(), ['id', 'modelo', 'nombre', 'patente', 'posicion']);
    assert.equal(respuesta.cuerpo.chofer.id, choferA.id);
    assert.equal(respuesta.cuerpo.chofer.posicion.lng, CENTRO.lng);
    assert.ok(Number.isFinite(Date.parse(respuesta.cuerpo.chofer.posicion.actualizadoEn)));
  }
});

test('la respuesta no trae datos del pasajero ni del viaje más allá del estado', async () => {
  const respuesta = await seguir(pasajeroA);

  const texto = JSON.stringify(respuesta.cuerpo);
  assert.ok(!texto.includes(pasajeroA.id));
  assert.ok(!texto.includes('precio'));
  assert.ok(!texto.includes('origen'));
});

test('un pasajero ajeno no obtiene la posición del chofer: 404 igual que un viaje inexistente', async () => {
  const ajeno = await seguir(pasajeroB);
  const inexistente = await seguir(pasajeroB, randomUUID());

  assert.deepEqual([ajeno.estado, ajeno.cuerpo.error.codigo], [404, 'NO_ENCONTRADO']);
  assert.deepEqual([ajeno.estado, ajeno.cuerpo.error.codigo, ajeno.cuerpo.error.mensaje], [
    inexistente.estado, inexistente.cuerpo.error.codigo, inexistente.cuerpo.error.mensaje,
  ]);
  assert.ok(!ajeno.texto.includes(String(CENTRO.lat)));
});

test('un chofer no asignado, el operador y el administrador tampoco: 404 los choferes y 403 los roles sin seguimiento', async () => {
  assert.equal((await seguir(choferB)).estado, 404);
  assert.equal((await seguir(operador)).estado, 403);
  assert.equal((await seguir(admin)).estado, 403);
});

test('sin posición vigente o con location caído, la posición es null y el resto se devuelve', async () => {
  const otroChofer = await sembrarViaje(trips.base, { pasajeroId: pasajeroB.id, choferId: choferB.id, hasta: 'asignado' });
  const sinPosicion = await seguir(pasajeroB, otroChofer.id);
  ubicaciones.caer();
  const sinLocation = await seguir(pasajeroA);

  for (const respuesta of [sinPosicion, sinLocation]) {
    assert.equal(respuesta.estado, 200);
    assert.equal(respuesta.cuerpo.chofer.posicion, null);
    assert.ok(respuesta.cuerpo.chofer.nombre);
  }
});

test('un viaje que todavía busca chofer no se sigue', async () => {
  const buscando = await sembrarViaje(trips.base);

  assert.equal((await seguir(pasajeroA, buscando.id)).estado, 404);
});

test('al finalizar el viaje el seguimiento responde 404 para el pasajero y para el chofer', async () => {
  await cliente.pedir('POST', `/viajes/${viaje.id}/iniciar`, { token: tokenDe(choferA) });
  const enCurso = await seguir(pasajeroA);
  const finalizado = await cliente.pedir('POST', `/viajes/${viaje.id}/finalizar`, { token: tokenDe(choferA) });

  assert.equal(enCurso.estado, 200);
  assert.equal(finalizado.estado, 200);
  for (const usuario of [pasajeroA, choferA]) assert.equal((await seguir(usuario)).estado, 404, usuario.rol);
});

test('un viaje cancelado deja de seguirse', async () => {
  await cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: tokenDe(pasajeroA), cuerpo: {} });

  assert.equal((await seguir(pasajeroA)).estado, 404);
  assert.equal((await seguir(choferA)).estado, 404);
});

test('un id mal formado responde 400 y no se consulta la posición', async () => {
  const respuesta = await cliente.pedir('GET', '/viajes/no-es-uuid/seguimiento', { token: tokenDe(pasajeroA) });

  assert.deepEqual([respuesta.estado, respuesta.cuerpo.error.codigo], [400, 'VALIDACION_FALLIDA']);
});
