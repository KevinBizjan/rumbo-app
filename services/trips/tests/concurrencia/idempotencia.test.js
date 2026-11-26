import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import {
  CENTRO, CERCA, crearCliente, levantarTrips, sembrarChofer, sembrarOferta, sembrarViaje, tokenDe, ubicarChofer, USUARIOS,
} from '../ayudas.js';

const { pasajeroA, choferA, choferB } = USUARIOS;
const SIMULTANEOS = 10;
const CUERPO_VIAJE = { origen: CENTRO, destino: CERCA };
let trips;
let cliente;
let ubicaciones;

before(async () => {
  ubicaciones = crearClienteUbicacionesMemoria();
  trips = await levantarTrips({ externos: { ubicaciones }, variables: { COBRO_DEMORA_MS: '150' } });
  cliente = crearCliente(trips.url);
});

beforeEach(async () => {
  await trips.reiniciar();
  await sembrarChofer(trips.base, { id: choferA.id, disponible: true });
  await sembrarChofer(trips.base, { id: choferB.id, disponible: true });
  ubicarChofer(ubicaciones, choferA.id);
});

after(() => trips.cerrar());

async function contar(tabla) {
  const { rows: [{ cantidad }] } = await trips.base.query(`SELECT count(*)::int AS cantidad FROM ${tabla}`);
  return cantidad;
}

function repetir(veces, pedido) {
  return Promise.all(Array.from({ length: veces }, pedido));
}

function verificarUnaSolaEjecucion(respuestas, etiqueta) {
  const hechas = respuestas.filter((respuesta) => respuesta.estado < 400);
  const enProceso = respuestas.filter((respuesta) => respuesta.estado === 409 && respuesta.cuerpo.error.codigo === 'IDEMPOTENCIA_EN_PROCESO');
  assert.ok(hechas.length >= 1, `${etiqueta}: nadie ejecutó el pedido`);
  assert.equal(hechas.length + enProceso.length, respuestas.length, `${etiqueta}: estados ${respuestas.map((r) => r.estado)}`);
  for (const respuesta of hechas) assert.deepEqual(respuesta.cuerpo, hechas[0].cuerpo, `${etiqueta}: respuestas distintas para la misma clave`);
}

test('pedir un viaje dos veces con la misma clave deja un solo viaje', async () => {
  const encabezados = { 'Idempotency-Key': randomUUID() };
  const token = tokenDe(pasajeroA);

  const primera = await cliente.pedir('POST', '/viajes', { token, cuerpo: CUERPO_VIAJE, encabezados });
  const segunda = await cliente.pedir('POST', '/viajes', { token, cuerpo: CUERPO_VIAJE, encabezados });

  assert.deepEqual([primera.estado, segunda.estado], [201, 201]);
  assert.equal(segunda.cuerpo.id, primera.cuerpo.id);
  assert.equal(await contar('viajes'), 1);
});

test('diez pedidos de viaje simultáneos con la misma clave crean un solo viaje con sus ofertas', async () => {
  const encabezados = { 'Idempotency-Key': randomUUID() };

  const respuestas = await repetir(SIMULTANEOS, () => cliente.pedir('POST', '/viajes', {
    token: tokenDe(pasajeroA), cuerpo: CUERPO_VIAJE, encabezados,
  }));

  verificarUnaSolaEjecucion(respuestas, 'POST /viajes');
  assert.equal(await contar('viajes'), 1);
  assert.equal(await contar('ofertas'), 1);
  const { rows: [{ estado }] } = await trips.base.query('SELECT estado FROM idempotencia');
  assert.equal(estado, 'completada');
});

test('la misma clave con dos pedidos distintos a la vez ejecuta uno solo y rechaza al otro con 422', async () => {
  const encabezados = { 'Idempotency-Key': randomUUID() };
  const otro = { origen: CERCA, destino: CENTRO };

  const respuestas = await repetir(SIMULTANEOS, (_, indice) => cliente.pedir('POST', '/viajes', {
    token: tokenDe(pasajeroA), cuerpo: indice % 2 === 0 ? CUERPO_VIAJE : otro, encabezados,
  }));

  assert.equal(await contar('viajes'), 1);
  const ejecutadas = respuestas.filter((respuesta) => respuesta.estado === 201);
  assert.ok(ejecutadas.length >= 1);
  for (const respuesta of ejecutadas) assert.deepEqual(respuesta.cuerpo, ejecutadas[0].cuerpo);
  const rechazadas = respuestas.filter((respuesta) => respuesta.estado === 422);
  assert.ok(rechazadas.every((respuesta) => respuesta.cuerpo.error.codigo === 'IDEMPOTENCIA_CLAVE_REUTILIZADA'));
});

test('diez aceptaciones simultáneas con la misma clave asignan una vez y avisan una vez', async () => {
  const viaje = await sembrarViaje(trips.base);
  await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferA.id });
  await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferB.id, orden: 2 });
  const encabezados = { 'Idempotency-Key': randomUUID() };

  const respuestas = await repetir(SIMULTANEOS, () => cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, {
    token: tokenDe(choferA), encabezados,
  }));

  verificarUnaSolaEjecucion(respuestas, 'POST /aceptar');
  const { rows: [final] } = await trips.base.query('SELECT estado, chofer_id, version FROM viajes WHERE id = $1', [viaje.id]);
  assert.deepEqual(final, { estado: 'asignado', chofer_id: choferA.id, version: viaje.version + 1 });
  assert.equal(await contar('notificaciones'), 1);
  const { rows: ofertas } = await trips.base.query('SELECT estado FROM ofertas ORDER BY orden');
  assert.deepEqual(ofertas.map((oferta) => oferta.estado), ['aceptada', 'cancelada']);
});

test('diez cancelaciones simultáneas con la misma clave cancelan una vez y avisan una vez', async () => {
  const viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'asignado' });
  const encabezados = { 'Idempotency-Key': randomUUID() };

  const respuestas = await repetir(SIMULTANEOS, () => cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, {
    token: tokenDe(pasajeroA), cuerpo: {}, encabezados,
  }));

  verificarUnaSolaEjecucion(respuestas, 'POST /cancelar');
  const { rows: [final] } = await trips.base.query('SELECT estado, version FROM viajes WHERE id = $1', [viaje.id]);
  assert.deepEqual(final, { estado: 'cancelado_pasajero', version: viaje.version + 1 });
  const { rows: avisos } = await trips.base.query('SELECT usuario_id, tipo FROM notificaciones');
  assert.deepEqual(avisos, [{ usuario_id: choferA.id, tipo: 'viaje_cancelado' }]);
});

test('diez finalizaciones simultáneas con la misma clave cobran una sola vez aunque la pasarela demore', async () => {
  const viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'en_curso' });
  const encabezados = { 'Idempotency-Key': randomUUID() };

  const respuestas = await repetir(SIMULTANEOS, () => cliente.pedir('POST', `/viajes/${viaje.id}/finalizar`, {
    token: tokenDe(choferA), encabezados,
  }));

  verificarUnaSolaEjecucion(respuestas, 'POST /finalizar');
  assert.ok(respuestas.some((respuesta) => respuesta.estado === 409), 'con la pasarela demorando, alguno vio la clave en proceso');
  const { rows: cobros } = await trips.base.query('SELECT viaje_id, estado FROM cobros');
  assert.deepEqual(cobros, [{ viaje_id: viaje.id, estado: 'aprobado' }]);
  const { rows: [{ estado }] } = await trips.base.query('SELECT estado FROM viajes WHERE id = $1', [viaje.id]);
  assert.equal(estado, 'finalizado');
});

test('diez finalizaciones simultáneas con claves distintas también cobran una sola vez: lo decide el estado y el UNIQUE de cobros', async () => {
  const viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'en_curso' });

  const respuestas = await repetir(SIMULTANEOS, () => cliente.pedir('POST', `/viajes/${viaje.id}/finalizar`, { token: tokenDe(choferA) }));

  assert.equal(respuestas.filter((respuesta) => respuesta.estado === 200).length, 1);
  assert.ok(respuestas.filter((respuesta) => respuesta.estado !== 200).every((respuesta) => respuesta.estado === 409));
  assert.equal(await contar('cobros'), 1);
});
