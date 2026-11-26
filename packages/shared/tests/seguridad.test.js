import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import express from 'express';
import { z } from 'zod';
import { contextoDePedido } from '../src/contexto.js';
import { crearManejadorDeErrores } from '../src/errores.js';
import { aplicarSeguridadBase, esquemaClaveIdempotencia, validar } from '../src/seguridad.js';
import { crearLoggerDePrueba, levantar } from './ayudas.js';

const ORIGEN_PERMITIDO = 'http://localhost:8080';
const ID = '3f0c8a52-6c2e-4b8a-9d61-2f1d5c7e9a10';
let url;
let cerrar;

before(async () => {
  const app = express();
  app.use(contextoDePedido);
  aplicarSeguridadBase(app, { origenes: [ORIGEN_PERMITIDO] });
  app.post('/viajes/:id', validar({
    params: z.strictObject({ id: z.uuid() }),
    query: z.strictObject({ modo: z.enum(['rapido']).optional() }),
    body: z.strictObject({ origen: z.strictObject({ lat: z.number(), lng: z.number() }) }),
  }), (req, res) => res.json(req.validado));
  app.post('/sin-cuerpo', validar(), (req, res) => res.json({ ok: true }));
  app.post('/con-clave', validar({ headers: z.object({ 'idempotency-key': esquemaClaveIdempotencia }) }), (req, res) => {
    res.json(req.validado.headers);
  });
  app.use(crearManejadorDeErrores({ mapa: {}, logger: crearLoggerDePrueba().logger }));
  ({ url, cerrar } = await levantar(app));
});

after(() => cerrar());

function enviar(ruta, cuerpo, encabezados = {}) {
  return fetch(`${url}${ruta}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...encabezados },
    body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
  });
}

async function camposRechazados(respuesta) {
  const { error } = await respuesta.json();
  assert.equal(respuesta.status, 400);
  assert.equal(error.codigo, 'VALIDACION_FALLIDA');
  return error.detalles.map((detalle) => detalle.campo);
}

test('responde con las cabeceras de helmet y sin X-Powered-By', async () => {
  const respuesta = await enviar('/sin-cuerpo', {});

  assert.equal(respuesta.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(respuesta.headers.get('content-security-policy'));
  assert.equal(respuesta.headers.get('x-powered-by'), null);
});

test('CORS solo autoriza los orígenes de la lista', async () => {
  const permitido = await enviar('/sin-cuerpo', {}, { Origin: ORIGEN_PERMITIDO });
  const ajeno = await enviar('/sin-cuerpo', {}, { Origin: 'http://atacante.test' });
  const previo = await fetch(`${url}/sin-cuerpo`, {
    method: 'OPTIONS',
    headers: { Origin: ORIGEN_PERMITIDO, 'Access-Control-Request-Method': 'POST' },
  });

  assert.equal(permitido.headers.get('access-control-allow-origin'), ORIGEN_PERMITIDO);
  assert.equal(ajeno.headers.get('access-control-allow-origin'), null);
  assert.equal(previo.headers.get('access-control-allow-headers'), 'Authorization,Content-Type,Idempotency-Key');
});

test('CORS expone al navegador X-Request-Id y los encabezados del límite', async () => {
  const permitido = await enviar('/sin-cuerpo', {}, { Origin: ORIGEN_PERMITIDO });

  const expuestos = permitido.headers.get('access-control-expose-headers').split(',').map((nombre) => nombre.trim().toLowerCase());
  assert.deepEqual(expuestos.sort(), ['ratelimit-limit', 'ratelimit-remaining', 'ratelimit-reset', 'retry-after', 'x-request-id']);
});

test('un pedido válido llega al handler con los datos en req.validado', async () => {
  const respuesta = await enviar(`/viajes/${ID}?modo=rapido`, { origen: { lat: -27.45, lng: -58.98 } });

  assert.equal(respuesta.status, 200);
  assert.deepEqual(await respuesta.json(), {
    params: { id: ID },
    query: { modo: 'rapido' },
    body: { origen: { lat: -27.45, lng: -58.98 } },
  });
});

test('un campo no declarado en el cuerpo, la ruta o la query responde 400', async () => {
  const respuesta = await enviar(`/viajes/no-es-uuid?extra=1`, { origen: { lat: 1, lng: 2, altura: 3 }, rol: 'administrador' });

  assert.deepEqual((await camposRechazados(respuesta)).sort(), [
    'body.origen.altura',
    'body.rol',
    'params.id',
    'query.extra',
  ]);
});

test('__proto__ y constructor.prototype se rechazan en la raíz y anidados sin contaminar Object.prototype', async () => {
  const cargas = [
    '{"origen":{"lat":1,"lng":2},"__proto__":{"contaminado":true}}',
    '{"origen":{"lat":1,"lng":2,"__proto__":{"contaminado":true}}}',
    '{"origen":{"lat":1,"lng":2},"constructor":{"prototype":{"contaminado":true}}}',
    '{"origen":{"lat":1,"lng":2,"constructor":{"prototype":{"contaminado":true}}}}',
  ];

  for (const carga of cargas) {
    const campos = await camposRechazados(await enviar(`/viajes/${ID}`, carga));
    assert.ok(campos.some((campo) => campo.endsWith('__proto__') || campo.endsWith('constructor')), carga);
  }
  assert.equal(Object.prototype.contaminado, undefined);
  assert.equal({}.contaminado, undefined);
});

test('una ruta sin cuerpo declarado rechaza cualquier campo', async () => {
  assert.deepEqual(await camposRechazados(await enviar('/sin-cuerpo', { algo: 1 })), ['body.algo']);
});

test('valida el formato de Idempotency-Key cuando se declara', async () => {
  const valida = await enviar('/con-clave', {}, { 'Idempotency-Key': 'clave_valida-123' });
  const corta = await enviar('/con-clave', {}, { 'Idempotency-Key': 'corta' });
  const conEspacios = await enviar('/con-clave', {}, { 'Idempotency-Key': 'tiene espacios y mas' });

  assert.deepEqual(await valida.json(), { 'idempotency-key': 'clave_valida-123' });
  assert.deepEqual(await camposRechazados(corta), ['headers.idempotency-key']);
  assert.deepEqual(await camposRechazados(conEspacios), ['headers.idempotency-key']);
});

test('un cuerpo de 200 kb responde 413', async () => {
  const respuesta = await enviar('/sin-cuerpo', { relleno: 'x'.repeat(200 * 1024) });

  assert.equal(respuesta.status, 413);
});

test('validar no acepta esquemas que dejan pasar campos no declarados', () => {
  assert.throws(() => validar({ body: z.object({ nombre: z.string() }) }), /strictObject/);
  assert.throws(() => validar({ query: z.object({}) }), /query/);
});

async function ipVista(proxiesConfiables, encabezados) {
  const app = express();
  aplicarSeguridadBase(app, { origenes: [ORIGEN_PERMITIDO], proxiesConfiables });
  app.get('/ip', (req, res) => res.json({ ip: req.ip }));
  const servidor = await levantar(app);
  try {
    return (await (await fetch(`${servidor.url}/ip`, { headers: encabezados })).json()).ip;
  } finally {
    await servidor.cerrar();
  }
}

test('sin proxies confiables ignora X-Forwarded-For: la IP no se puede falsificar', async () => {
  assert.notEqual(await ipVista(0, { 'X-Forwarded-For': '203.0.113.7' }), '203.0.113.7');
});

test('con un proxy confiable la IP del cliente sale de X-Forwarded-For', async () => {
  assert.equal(await ipVista(1, { 'X-Forwarded-For': '203.0.113.7' }), '203.0.113.7');
});

test('con un proxy confiable toma la última IP que agregó el proxy y no una falsificada por el cliente', async () => {
  assert.equal(await ipVista(1, { 'X-Forwarded-For': '1.2.3.4, 203.0.113.7' }), '203.0.113.7');
});
