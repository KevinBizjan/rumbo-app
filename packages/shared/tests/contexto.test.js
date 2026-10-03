import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as esperar } from 'node:timers/promises';
import express from 'express';
import { contextoDePedido, obtenerContexto } from '../src/contexto.js';
import { levantar } from './ayudas.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function idEnUnTimer() {
  return new Promise((resolve) => setTimeout(() => resolve(obtenerContexto().idPedido), 5));
}

test('el idPedido se conserva a través de await y de timers, y dos pedidos simultáneos no se pisan', async (t) => {
  const app = express();
  app.use(contextoDePedido);
  app.get('/eco/:espera', async (req, res) => {
    const alEntrar = obtenerContexto().idPedido;
    await esperar(Number(req.params.espera));
    const trasAwait = obtenerContexto().idPedido;
    const enTimer = await idEnUnTimer();
    res.json({ alEntrar, trasAwait, enTimer });
  });
  const { url, cerrar } = await levantar(app);
  t.after(cerrar);

  const [lento, rapido] = await Promise.all([fetch(`${url}/eco/60`), fetch(`${url}/eco/1`)]);

  for (const respuesta of [lento, rapido]) {
    const id = respuesta.headers.get('x-request-id');
    assert.match(id, UUID);
    assert.deepEqual(await respuesta.json(), { alEntrar: id, trasAwait: id, enTimer: id });
  }
  assert.notEqual(lento.headers.get('x-request-id'), rapido.headers.get('x-request-id'));
});

test('fuera de un pedido el contexto está vacío', () => {
  assert.deepEqual(obtenerContexto(), {});
});
