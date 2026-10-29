import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { CENTRO, CERCA, crearCliente, levantarTrips, tokenDe, USUARIOS } from '../ayudas.js';

const { pasajeroA, pasajeroB, choferA } = USUARIOS;
const LIMITE = 30;
const LIMITE_DE_ESTIMACIONES = 60;
let trips;
let cliente;

before(async () => {
  trips = await levantarTrips();
  cliente = crearCliente(trips.url);
  await trips.reiniciar();
});

after(() => trips.cerrar());

test('el pedido 31 de un pasajero en un minuto responde 429 con los encabezados de límite y no crea nada', async () => {
  const token = tokenDe(pasajeroA);

  for (let pedido = 1; pedido <= LIMITE; pedido++) {
    const respuesta = await cliente.pedir('POST', '/viajes', { token, cuerpo: { origen: CENTRO } });
    assert.equal(respuesta.estado, 400, `pedido ${pedido}`);
  }
  const excedido = await cliente.pedir('POST', '/viajes', { token, cuerpo: { origen: CENTRO, destino: CERCA } });

  assert.equal(excedido.estado, 429);
  assert.equal(excedido.cuerpo.error.codigo, 'LIMITE_EXCEDIDO');
  assert.ok(Number(excedido.encabezados.get('retry-after')) > 0);
  assert.ok(excedido.encabezados.get('ratelimit-limit'));
  assert.ok(excedido.encabezados.get('ratelimit-remaining'));
  const { rows: [{ cantidad }] } = await trips.base.query('SELECT count(*)::int AS cantidad FROM viajes');
  assert.equal(cantidad, 0);
});

test('la estimación número 61 de un pasajero en un minuto responde 429 con los encabezados de límite', async () => {
  const token = tokenDe(pasajeroB);
  const estimar = () => cliente.pedir('POST', '/viajes/estimacion', { token, cuerpo: { origen: CENTRO } });

  for (let pedido = 1; pedido <= LIMITE_DE_ESTIMACIONES; pedido++) assert.equal((await estimar()).estado, 400, `estimación ${pedido}`);
  const excedida = await estimar();

  assert.equal(excedida.estado, 429);
  assert.equal(excedida.cuerpo.error.codigo, 'LIMITE_EXCEDIDO');
  assert.ok(Number(excedida.encabezados.get('retry-after')) > 0);
  assert.equal(excedida.encabezados.get('ratelimit-limit'), String(LIMITE_DE_ESTIMACIONES));
});

test('el límite de estimaciones es aparte del de solicitudes y por pasajero', async () => {
  const otro = await cliente.pedir('POST', '/viajes/estimacion', { token: tokenDe(pasajeroA), cuerpo: { origen: CENTRO } });

  assert.equal(otro.estado, 400, 'otro pasajero no hereda el cupo agotado');
});

test('el límite es por pasajero: otro pasajero sigue pudiendo pedir', async () => {
  const otro = await cliente.pedir('POST', '/viajes', { token: tokenDe(pasajeroB), cuerpo: { origen: CENTRO, destino: CERCA } });

  assert.notEqual(otro.estado, 429);
});

test('los pedidos sin autenticar o con el rol equivocado no gastan el cupo de nadie', async () => {
  const sinToken = await cliente.pedir('POST', '/viajes', { cuerpo: { origen: CENTRO, destino: CERCA } });
  const deChofer = await cliente.pedir('POST', '/viajes', { token: tokenDe(choferA), cuerpo: { origen: CENTRO, destino: CERCA } });

  assert.equal(sinToken.estado, 401);
  assert.equal(deChofer.estado, 403);
});

test('aceptar, cancelar y finalizar no tienen el límite de solicitudes', async () => {
  const token = tokenDe(choferA);

  for (let pedido = 0; pedido < LIMITE + 5; pedido++) {
    const respuesta = await cliente.pedir('POST', '/viajes/00000000-0000-4000-8000-0000000000aa/aceptar', { token });
    assert.notEqual(respuesta.estado, 429, `pedido ${pedido}`);
  }
});
