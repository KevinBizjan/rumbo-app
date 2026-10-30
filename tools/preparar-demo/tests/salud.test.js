import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { comprobarSalud } from '../src/salud.js';

let servidor;
let url;
let respuestas;

before(async () => {
  servidor = createServer((req, res) => {
    res.statusCode = respuestas[req.url] ?? 404;
    res.end();
  });
  servidor.listen(0);
  await once(servidor, 'listening');
  url = `http://127.0.0.1:${servidor.address().port}`;
});

after(() => new Promise((resolver) => servidor.close(resolver)));

test('pasa cuando /health y /ready responden 200', async () => {
  respuestas = { '/health': 200, '/ready': 200 };

  assert.deepEqual(await comprobarSalud({ nombre: 'trips', url }), { nombre: 'trips responde /health y /ready', estado: 'ok' });
});

test('un /ready en 503 es una falla que dice qué ruta y qué estado', async () => {
  respuestas = { '/health': 200, '/ready': 503 };

  const resultado = await comprobarSalud({ nombre: 'trips', url });

  assert.equal(resultado.estado, 'falla');
  assert.deepEqual(resultado.detalle, ['/ready respondió 503']);
});

test('un servicio que no escucha es una falla por cada ruta', async () => {
  const resultado = await comprobarSalud({ nombre: 'identity', url: 'http://127.0.0.1:1' });

  assert.equal(resultado.estado, 'falla');
  assert.equal(resultado.detalle.length, 2);
  assert.match(resultado.detalle[0], /\/health no responde/);
});

test('se pueden pedir otras rutas, por ejemplo solo la raíz de la web', async () => {
  respuestas = { '/': 200 };

  assert.deepEqual(await comprobarSalud({ nombre: 'web', url, rutas: ['/'] }), { nombre: 'web responde /', estado: 'ok' });
});
