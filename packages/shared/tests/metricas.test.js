import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import express from 'express';
import { contextoDePedido } from '../src/contexto.js';
import { crearManejadorDeErrores } from '../src/errores.js';
import { crearRutaDeMetricas, lagEnMilisegundos } from '../src/metricas.js';
import { crearLoggerDePrueba, levantar } from './ayudas.js';

const CLAVE = randomBytes(16).toString('hex');

function bloquearElEventLoop(milisegundos) {
  const fin = performance.now() + milisegundos;
  while (performance.now() < fin);
}

test('/metricas exige la clave interna y mide el lag del event loop y la memoria', async (t) => {
  const app = express();
  app.use(contextoDePedido);
  app.use(crearRutaDeMetricas({ claveInterna: CLAVE }));
  app.get('/bloquear', (req, res) => {
    bloquearElEventLoop(120);
    res.json({ ok: true });
  });
  app.use(crearManejadorDeErrores({ mapa: {}, logger: crearLoggerDePrueba().logger }));
  const { url, cerrar } = await levantar(app);
  t.after(cerrar);

  const sinClave = await fetch(`${url}/metricas`);
  await fetch(`${url}/bloquear`);
  const conClave = await fetch(`${url}/metricas`, { headers: { 'X-Internal-Key': CLAVE } });
  const metricas = await conClave.json();

  assert.equal(sinClave.status, 401);
  assert.equal(conClave.status, 200);
  assert.deepEqual(Object.keys(metricas), ['lagEventLoopMs', 'memoria', 'uptimeS']);
  assert.ok(metricas.lagEventLoopMs.max >= 100, `max = ${metricas.lagEventLoopMs.max}`);
  assert.ok(metricas.lagEventLoopMs.p50 <= metricas.lagEventLoopMs.p99);
  assert.ok(metricas.memoria.rss > metricas.memoria.heapUsed);
});

test('el lag descuenta la resolución del muestreo, que el histograma incluye en cada medición', () => {
  assert.equal(lagEnMilisegundos(10_000_000), 0);
  assert.equal(lagEnMilisegundos(10_140_000), 0.14);
  assert.equal(lagEnMilisegundos(130_000_000), 120);
  assert.equal(lagEnMilisegundos(4_000_000), 0);
});
