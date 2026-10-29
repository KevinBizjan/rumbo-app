import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { armarCurl, ErrorApi, nuevaClave, pedidosRegistrados, pedir } from '../js/api.js';

const fetchOriginal = globalThis.fetch;

function responder(estado, cuerpo, encabezados = {}) {
  let recibido = null;
  globalThis.fetch = async (url, opciones) => {
    recibido = { url, opciones };
    return new Response(cuerpo === null ? null : JSON.stringify(cuerpo), { status: estado, headers: encabezados });
  };
  return () => recibido;
}

afterEach(() => {
  globalThis.fetch = fetchOriginal;
});

describe('nuevaClave', () => {
  it('es un uuid v4 que cumple el formato de Idempotency-Key', () => {
    const clave = nuevaClave();
    assert.match(clave, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.match(clave, /^[A-Za-z0-9_-]{8,128}$/);
    assert.notEqual(clave, nuevaClave());
  });
});

describe('armarCurl', () => {
  it('no copia el token: deja la variable', () => {
    const curl = armarCurl({ metodo: 'POST', url: 'http://localhost:3002/viajes', cuerpo: { a: 1 }, clave: 'clave-12345', conToken: true });
    assert.match(curl, /Authorization: Bearer \$TOKEN/);
    assert.match(curl, /Idempotency-Key: clave-12345/);
    assert.match(curl, /-d '\{"a":1\}'/);
  });

  it('escapa las comillas simples del cuerpo', () => {
    const curl = armarCurl({ metodo: 'POST', url: 'http://x', cuerpo: { motivo: "l'auto" } });
    assert.ok(curl.includes("l'\\''auto"));
  });
});

describe('pedir', () => {
  it('manda token, clave y cuerpo, y registra el pedido en la consola', async () => {
    const recibido = responder(201, { id: 'v1' });
    const datos = await pedir('trips', 'POST', '/viajes', { token: 'abc', clave: 'clave-12345', cuerpo: { origen: 1 } });
    assert.deepEqual(datos, { id: 'v1' });
    const { url, opciones } = recibido();
    assert.equal(url, 'http://localhost:3002/viajes');
    assert.equal(opciones.headers.Authorization, 'Bearer abc');
    assert.equal(opciones.headers['Idempotency-Key'], 'clave-12345');
    assert.equal(opciones.body, '{"origen":1}');
    const entrada = pedidosRegistrados()[0];
    assert.equal(entrada.estado, 201);
    assert.equal(entrada.clave, 'clave-12345');
  });

  it('un error de la API conserva codigo, correlacion y Retry-After', async () => {
    responder(429, { error: { codigo: 'LIMITE_EXCEDIDO', mensaje: 'Demasiados pedidos', idCorrelacion: 'corr-1' } }, { 'Retry-After': '30' });
    await assert.rejects(pedir('identity', 'POST', '/auth/login', { cuerpo: {} }), (error) => {
      assert.ok(error instanceof ErrorApi);
      assert.equal(error.estado, 429);
      assert.equal(error.codigo, 'LIMITE_EXCEDIDO');
      assert.equal(error.idCorrelacion, 'corr-1');
      assert.equal(error.retryAfter, '30');
      return true;
    });
    assert.equal(pedidosRegistrados()[0].idCorrelacion, 'corr-1');
  });

  it('sin red responde SIN_CONEXION y queda en la consola', async () => {
    globalThis.fetch = async () => {
      throw new TypeError('fetch failed');
    };
    await assert.rejects(pedir('location', 'GET', '/health'), (error) => error.codigo === 'SIN_CONEXION' && error.estado === 0);
    assert.equal(pedidosRegistrados()[0].estado, 0);
  });
});
