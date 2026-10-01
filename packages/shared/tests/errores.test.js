import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import express from 'express';
import { contextoDePedido } from '../src/contexto.js';
import { crearManejadorDeErrores } from '../src/errores.js';
import { crearLoggerDePrueba, levantar } from './ayudas.js';

const { logger, lineas } = crearLoggerDePrueba();
let url;
let cerrar;

before(async () => {
  const app = express();
  app.use(contextoDePedido);
  app.use(express.json({ limit: '100kb' }));
  app.get('/falla-base', async () => {
    throw Object.assign(new Error('relation "usuarios" does not exist'), { code: '42P01' });
  });
  app.get('/falla-dominio', () => {
    throw Object.assign(new Error('El viaje ya no está disponible'), { esDeDominio: true, codigo: 'VIAJE_NO_DISPONIBLE' });
  });
  app.post('/eco', (req, res) => res.json(req.body));
  app.use(crearManejadorDeErrores({ mapa: { VIAJE_NO_DISPONIBLE: 409 }, logger }));
  ({ url, cerrar } = await levantar(app));
});

after(() => cerrar());

test('un error inesperado responde 500 genérico y el detalle queda solo en el log con el mismo idPedido', async () => {
  const respuesta = await fetch(`${url}/falla-base`);
  const texto = await respuesta.text();
  const idCorrelacion = respuesta.headers.get('x-request-id');

  assert.equal(respuesta.status, 500);
  assert.deepEqual(JSON.parse(texto), { error: { codigo: 'ERROR_INTERNO', mensaje: 'Error interno', idCorrelacion } });
  for (const fuga of ['relation', 'usuarios', '42P01', 'stack', '.js']) assert.ok(!texto.includes(fuga), fuga);

  const lineaDelError = lineas.find((linea) => linea.idPedido === idCorrelacion && linea.nivel === 'error');
  assert.equal(lineaDelError.error.mensaje, 'relation "usuarios" does not exist');
  assert.equal(lineaDelError.error.codigo, '42P01');
  assert.match(lineaDelError.error.stack, /errores\.test\.js/);
});

test('un error de dominio se traduce con el mapa del servicio', async () => {
  const respuesta = await fetch(`${url}/falla-dominio`);
  const { error } = await respuesta.json();

  assert.equal(respuesta.status, 409);
  assert.equal(error.codigo, 'VIAJE_NO_DISPONIBLE');
  assert.equal(error.mensaje, 'El viaje ya no está disponible');
});

test('un JSON inválido responde 400 sin el mensaje del parser', async () => {
  const respuesta = await fetch(`${url}/eco`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"email": ',
  });
  const texto = await respuesta.text();

  assert.equal(respuesta.status, 400);
  assert.equal(JSON.parse(texto).error.codigo, 'VALIDACION_FALLIDA');
  assert.ok(!texto.includes('Unexpected') && !texto.includes('JSON at position'));
});

test('un cuerpo de más de 100 kb responde 413', async () => {
  const respuesta = await fetch(`${url}/eco`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ relleno: 'x'.repeat(200 * 1024) }),
  });

  assert.equal(respuesta.status, 413);
  assert.equal((await respuesta.json()).error.codigo, 'CUERPO_DEMASIADO_GRANDE');
});

test('una ruta inexistente responde 404 con el formato único', async () => {
  const respuesta = await fetch(`${url}/no-existe`);
  const { error } = await respuesta.json();

  assert.equal(respuesta.status, 404);
  assert.equal(error.codigo, 'NO_ENCONTRADO');
  assert.equal(error.idCorrelacion, respuesta.headers.get('x-request-id'));
});
