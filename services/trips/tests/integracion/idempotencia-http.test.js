import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import { crearCobroMemoria } from '../../src/infra/memoria/cobro-memoria.js';
import {
  CENTRO, CERCA, crearCliente, levantarTrips, sembrarChofer, sembrarOferta, sembrarViaje, tokenDe, ubicarChofer, USUARIOS,
} from '../ayudas.js';

const { pasajeroA, choferA, choferB } = USUARIOS;
const CUERPO_VIAJE = { origen: CENTRO, destino: CERCA };
const pasajero = tokenDe(pasajeroA);
let trips;
let cliente;
let pasarela;
let ubicaciones;

before(async () => {
  pasarela = crearCobroMemoria();
  ubicaciones = crearClienteUbicacionesMemoria();
  trips = await levantarTrips({ externos: { pasarela, ubicaciones } });
  cliente = crearCliente(trips.url);
});

beforeEach(async () => {
  await trips.reiniciar();
  pasarela.recuperar();
  pasarela.cobros.length = 0;
  await sembrarChofer(trips.base, { id: choferA.id, disponible: true });
  await sembrarChofer(trips.base, { id: choferB.id, disponible: true });
  ubicarChofer(ubicaciones, choferA.id);
});

after(() => trips.cerrar());

const clave = () => ({ 'Idempotency-Key': randomUUID() });

async function contar(tabla) {
  const { rows: [{ cantidad }] } = await trips.base.query(`SELECT count(*)::int AS cantidad FROM ${tabla}`);
  return cantidad;
}

test('sin Idempotency-Key, o con una mal formada, las cuatro operaciones responden 400 y no hacen nada', async () => {
  const viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'en_curso' });
  const operaciones = [
    ['POST', '/viajes', pasajero, CUERPO_VIAJE],
    ['POST', `/viajes/${viaje.id}/cancelar`, pasajero, {}],
    ['POST', `/viajes/${viaje.id}/aceptar`, tokenDe(choferB)],
    ['POST', `/viajes/${viaje.id}/finalizar`, tokenDe(choferA)],
  ];

  for (const [metodo, ruta, token, cuerpo] of operaciones) {
    const sin = await cliente.pedir(metodo, ruta, { token, cuerpo, sinClave: true });
    assert.equal(sin.estado, 400, ruta);
    assert.equal(sin.cuerpo.error.codigo, 'CLAVE_IDEMPOTENCIA_REQUERIDA');
    for (const mala of ['corta', 'con espacios no valen', 'x'.repeat(129), 'a/b/c/d/e/f/g/h']) {
      const respuesta = await cliente.pedir(metodo, ruta, { token, cuerpo, encabezados: { 'Idempotency-Key': mala } });
      assert.equal(respuesta.estado, 400, `${ruta} ${mala}`);
      assert.equal(respuesta.cuerpo.error.codigo, 'VALIDACION_FALLIDA');
    }
  }

  assert.equal(await contar('cobros'), 0);
  assert.equal((await trips.base.query('SELECT estado FROM viajes WHERE id = $1', [viaje.id])).rows[0].estado, 'en_curso');
  assert.equal(await contar('viajes'), 1);
  assert.equal(await contar('idempotencia'), 0);
});

test('pedir un viaje dos veces con la misma clave crea uno solo y devuelve la misma respuesta', async () => {
  const encabezados = clave();

  const primera = await cliente.pedir('POST', '/viajes', { token: pasajero, cuerpo: CUERPO_VIAJE, encabezados });
  const segunda = await cliente.pedir('POST', '/viajes', { token: pasajero, cuerpo: CUERPO_VIAJE, encabezados });

  assert.equal(primera.estado, 201);
  assert.equal(segunda.estado, 201);
  assert.deepEqual(segunda.cuerpo, primera.cuerpo);
  assert.equal(await contar('viajes'), 1);
  assert.equal(await contar('ofertas'), 1);
});

test('la misma clave con otro pedido responde 422 y no crea nada', async () => {
  const encabezados = clave();
  await cliente.pedir('POST', '/viajes', { token: pasajero, cuerpo: CUERPO_VIAJE, encabezados });

  const otro = await cliente.pedir('POST', '/viajes', {
    token: pasajero, cuerpo: { origen: CERCA, destino: CENTRO }, encabezados,
  });

  assert.equal(otro.estado, 422);
  assert.equal(otro.cuerpo.error.codigo, 'IDEMPOTENCIA_CLAVE_REUTILIZADA');
  assert.equal(await contar('viajes'), 1);
});

test('un pedido inválido responde 400 sin consumir la clave: el pedido corregido con la misma clave se ejecuta', async () => {
  const encabezados = clave();

  const invalido = await cliente.pedir('POST', '/viajes', { token: pasajero, cuerpo: { origen: CENTRO }, encabezados });
  const corregido = await cliente.pedir('POST', '/viajes', { token: pasajero, cuerpo: CUERPO_VIAJE, encabezados });

  assert.equal(invalido.estado, 400);
  assert.equal(corregido.estado, 201);
  assert.equal(await contar('viajes'), 1);
});

test('aceptar con la misma clave devuelve la respuesta guardada: una sola asignación y un solo aviso', async () => {
  const viaje = await sembrarViaje(trips.base);
  await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferA.id });
  const encabezados = clave();

  const primera = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferA), encabezados });
  const segunda = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferA), encabezados });

  assert.equal(primera.estado, 200);
  assert.deepEqual(segunda.cuerpo, primera.cuerpo);
  assert.equal(await contar('notificaciones'), 1);
  const { rows: [{ version }] } = await trips.base.query('SELECT version FROM viajes WHERE id = $1', [viaje.id]);
  assert.equal(version, viaje.version + 1);
});

test('aceptar de nuevo con otra clave, en cambio, es un pedido distinto y responde VIAJE_NO_DISPONIBLE', async () => {
  const viaje = await sembrarViaje(trips.base);
  await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferA.id });
  await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferA) });

  const otra = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferA) });

  assert.equal(otra.estado, 409);
  assert.equal(otra.cuerpo.error.codigo, 'VIAJE_NO_DISPONIBLE');
});

test('cancelar con la misma clave cancela una vez y avisa una sola vez', async () => {
  const viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'asignado' });
  const encabezados = clave();

  const primera = await cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: pasajero, cuerpo: {}, encabezados });
  const segunda = await cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: pasajero, cuerpo: {}, encabezados });

  assert.equal(primera.estado, 200);
  assert.deepEqual(segunda.cuerpo, primera.cuerpo);
  assert.equal(await contar('notificaciones'), 1);
});

test('finalizar con la misma clave cobra una vez y devuelve el mismo resultado', async () => {
  const viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'en_curso' });
  const encabezados = clave();

  const primera = await cliente.pedir('POST', `/viajes/${viaje.id}/finalizar`, { token: tokenDe(choferA), encabezados });
  const segunda = await cliente.pedir('POST', `/viajes/${viaje.id}/finalizar`, { token: tokenDe(choferA), encabezados });

  assert.equal(primera.estado, 200);
  assert.deepEqual(segunda.cuerpo, primera.cuerpo);
  assert.equal(await contar('cobros'), 1);
  assert.equal(pasarela.cobros.length, 1);
});

test('si la pasarela cae, finalizar responde 503 y libera la clave: el reintento con la misma clave cobra', async () => {
  const viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'en_curso' });
  const encabezados = clave();
  pasarela.caer();

  const fallida = await cliente.pedir('POST', `/viajes/${viaje.id}/finalizar`, { token: tokenDe(choferA), encabezados });
  assert.equal(fallida.estado, 503);
  assert.equal(await contar('idempotencia'), 0);

  pasarela.recuperar();
  const reintento = await cliente.pedir('POST', `/viajes/${viaje.id}/finalizar`, { token: tokenDe(choferA), encabezados });

  assert.equal(reintento.estado, 200);
  assert.equal(await contar('cobros'), 1);
});

test('un rechazo de negocio también se guarda: repetir la misma clave devuelve el mismo rechazo', async () => {
  const viaje = await sembrarViaje(trips.base);
  const encabezados = clave();

  const primera = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferB), encabezados });
  await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferB.id });
  const segunda = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferB), encabezados });

  assert.equal(primera.estado, 409);
  assert.deepEqual(segunda.cuerpo, primera.cuerpo);
  assert.equal((await trips.base.query('SELECT estado FROM viajes WHERE id = $1', [viaje.id])).rows[0].estado, 'solicitado');
});

test('la clave es por usuario: la clave de otro usuario no devuelve su respuesta guardada', async () => {
  const viajeA = await sembrarViaje(trips.base);
  const viajeB = await sembrarViaje(trips.base);
  await sembrarOferta(trips.base, { viajeId: viajeA.id, choferId: choferA.id });
  await sembrarOferta(trips.base, { viajeId: viajeB.id, choferId: choferB.id });
  const encabezados = clave();

  const deA = await cliente.pedir('POST', `/viajes/${viajeA.id}/aceptar`, { token: tokenDe(choferA), encabezados });
  const deB = await cliente.pedir('POST', `/viajes/${viajeB.id}/aceptar`, { token: tokenDe(choferB), encabezados });

  assert.equal(deA.cuerpo.id, viajeA.id);
  assert.equal(deB.estado, 200);
  assert.equal(deB.cuerpo.id, viajeB.id);
  assert.equal(deB.cuerpo.choferId, choferB.id);
});

test('las claves de más de 24 horas se purgan y las recientes no', async () => {
  await cliente.pedir('POST', '/viajes', { token: pasajero, cuerpo: CUERPO_VIAJE });
  await cliente.pedir('POST', '/viajes', { token: pasajero, cuerpo: CUERPO_VIAJE });
  await trips.base.query("UPDATE idempotencia SET creado_en = now() - interval '25 hours' WHERE ctid = (SELECT ctid FROM idempotencia LIMIT 1)");

  assert.equal(await trips.storeIdempotencia.purgarVencidas(), 1);
  assert.equal(await contar('idempotencia'), 1);
});
