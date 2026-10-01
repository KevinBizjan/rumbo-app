import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { contextoDePedido } from '../src/contexto.js';
import { crearManejadorDeErrores } from '../src/errores.js';
import { crearLimiteDeTasa } from '../src/limite-de-tasa.js';
import { crearLoggerDePrueba, levantar } from './ayudas.js';

function crearApp(limite) {
  const app = express();
  app.use(contextoDePedido);
  app.get('/login', limite, (req, res) => res.json({ ok: true }));
  app.use(crearManejadorDeErrores({ mapa: {}, logger: crearLoggerDePrueba().logger }));
  return app;
}

test('al superar el límite responde 429 con el formato único, Retry-After y RateLimit-*', async (t) => {
  const { url, cerrar } = await levantar(crearApp(crearLimiteDeTasa({ maximo: 2, ventanaMs: 60_000 })));
  t.after(cerrar);

  const estados = [];
  for (let i = 0; i < 3; i++) estados.push((await fetch(`${url}/login`)).status);
  const rechazado = await fetch(`${url}/login`);

  assert.deepEqual(estados, [200, 200, 429]);
  assert.equal(rechazado.status, 429);
  assert.equal((await rechazado.json()).error.codigo, 'LIMITE_EXCEDIDO');
  assert.ok(Number(rechazado.headers.get('retry-after')) > 0);
  assert.equal(rechazado.headers.get('ratelimit-limit'), '2');
  assert.equal(rechazado.headers.get('ratelimit-remaining'), '0');
  assert.ok(rechazado.headers.get('ratelimit-reset'));
});

test('con una clave propia cuenta por separado a cada usuario', async (t) => {
  const limite = crearLimiteDeTasa({ maximo: 1, ventanaMs: 60_000, clave: (req) => req.headers['x-usuario'] });
  const { url, cerrar } = await levantar(crearApp(limite));
  t.after(cerrar);
  const pedirComo = (usuario) => fetch(`${url}/login`, { headers: { 'X-Usuario': usuario } }).then((r) => r.status);

  assert.deepEqual([await pedirComo('ana'), await pedirComo('ana'), await pedirComo('beto')], [200, 429, 200]);
});
