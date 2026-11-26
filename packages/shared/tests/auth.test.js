import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import express from 'express';
import { SignJWT } from 'jose';
import { autenticar, requerirClaveInterna, requerirRol } from '../src/auth.js';
import { contextoDePedido } from '../src/contexto.js';
import { crearManejadorDeErrores } from '../src/errores.js';
import { crearLoggerDePrueba, levantar } from './ayudas.js';

const SECRETO = randomBytes(32).toString('hex');
const CLAVE_INTERNA = randomBytes(16).toString('hex');
const USUARIO = { sub: '3f0c8a52-6c2e-4b8a-9d61-2f1d5c7e9a10', rol: 'pasajero' };
const { logger, lineas } = crearLoggerDePrueba();
let url;
let cerrar;

before(async () => {
  const app = express();
  app.use(contextoDePedido);
  app.get('/yo', autenticar({ secreto: SECRETO }), (req, res) => {
    logger.info('Perfil consultado');
    res.json(req.usuario);
  });
  app.get('/admin', autenticar({ secreto: SECRETO }), requerirRol('operador', 'administrador'), (req, res) => res.json({ ok: true }));
  app.get('/interno', requerirClaveInterna(CLAVE_INTERNA), (req, res) => {
    logger.info('Pedido interno atendido');
    res.json({ ok: true });
  });
  app.use(crearManejadorDeErrores({ mapa: {}, logger }));
  ({ url, cerrar } = await levantar(app));
});

after(() => cerrar());

function firmar(payload, { secreto = SECRETO, alg = 'HS256', expira = '5m' } = {}) {
  const jwt = new SignJWT(payload).setProtectedHeader({ alg }).setIssuedAt();
  if (expira) jwt.setExpirationTime(expira);
  return jwt.sign(new TextEncoder().encode(secreto));
}

function tokenSinFirma(payload) {
  const codificar = (objeto) => Buffer.from(JSON.stringify(objeto)).toString('base64url');
  return `${codificar({ alg: 'none', typ: 'JWT' })}.${codificar({ ...payload, exp: Math.floor(Date.now() / 1000) + 300 })}.`;
}

function pedir(ruta, encabezados) {
  return fetch(`${url}${ruta}`, { headers: encabezados });
}

function conToken(ruta, token) {
  return pedir(ruta, { Authorization: `Bearer ${token}` });
}

test('un token válido deja el usuario en req.usuario y en el contexto de los logs', async () => {
  const respuesta = await conToken('/yo', await firmar(USUARIO));

  assert.equal(respuesta.status, 200);
  assert.deepEqual(await respuesta.json(), { id: USUARIO.sub, rol: 'pasajero' });
  const linea = lineas.find((l) => l.mensaje === 'Perfil consultado');
  assert.equal(linea.usuarioId, USUARIO.sub);
});

test('se rechazan con 401 los tokens alg none, vencidos, de otra firma, sin exp o con otro algoritmo', async () => {
  const casos = {
    'alg none': tokenSinFirma(USUARIO),
    vencido: await firmar(USUARIO, { expira: Math.floor(Date.now() / 1000) - 60 }),
    'otra firma': await firmar(USUARIO, { secreto: randomBytes(32).toString('hex') }),
    'sin exp': await firmar(USUARIO, { expira: null }),
    HS512: await firmar(USUARIO, { alg: 'HS512' }),
    'rol inexistente': await firmar({ ...USUARIO, rol: 'superusuario' }),
    'sub que no es uuid': await firmar({ ...USUARIO, sub: "1' OR '1'='1" }),
  };

  for (const [caso, token] of Object.entries(casos)) {
    const respuesta = await conToken('/yo', token);
    assert.equal(respuesta.status, 401, caso);
    assert.equal((await respuesta.json()).error.codigo, 'NO_AUTENTICADO', caso);
  }
});

test('sin encabezado o con otro esquema responde 401', async () => {
  assert.equal((await pedir('/yo')).status, 401);
  assert.equal((await pedir('/yo', { Authorization: 'Basic dXNlcjpwYXNz' })).status, 401);
  assert.equal((await pedir('/yo', { Authorization: 'Bearer' })).status, 401);
});

test('requerirRol responde 403 al rol que no corresponde y deja pasar a los permitidos', async () => {
  const pasajero = await conToken('/admin', await firmar(USUARIO));
  const operador = await conToken('/admin', await firmar({ ...USUARIO, rol: 'operador' }));

  assert.equal(pasajero.status, 403);
  assert.equal((await pasajero.json()).error.codigo, 'PROHIBIDO');
  assert.equal(operador.status, 200);
});

test('requerirClaveInterna responde 401 sin clave o con otra clave', async () => {
  assert.equal((await pedir('/interno')).status, 401);
  assert.equal((await pedir('/interno', { 'X-Internal-Key': 'clave-incorrecta' })).status, 401);
  assert.equal((await pedir('/interno', { 'X-Internal-Key': `${CLAVE_INTERNA}x` })).status, 401);
});

test('con la clave correcta pasa y registra el idPedido del servicio que llamó', async () => {
  const idPedidoOrigen = '9b2d7c1e-4f3a-4e6b-8a5d-1c2b3a4d5e6f';
  const respuesta = await pedir('/interno', { 'X-Internal-Key': CLAVE_INTERNA, 'X-Request-Id': idPedidoOrigen });

  assert.equal(respuesta.status, 200);
  const linea = lineas.find((l) => l.mensaje === 'Pedido interno atendido');
  assert.equal(linea.idPedidoOrigen, idPedidoOrigen);
  assert.notEqual(linea.idPedido, idPedidoOrigen);
});
