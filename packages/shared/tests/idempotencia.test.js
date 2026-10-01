import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import express from 'express';
import { contextoDePedido } from '../src/contexto.js';
import { crearErrorHttp, crearManejadorDeErrores } from '../src/errores.js';
import { exigirIdempotencia, USUARIO_ANONIMO } from '../src/idempotencia.js';
import { crearStoreIdempotenciaPg } from '../src/idempotencia-pg.js';
import { baseDeTestLimpia, crearLoggerDePrueba, levantar } from './ayudas.js';

const MIGRACIONES = path.join(import.meta.dirname, 'fixtures', 'migraciones-idempotencia');
const ANA = '3f0c8a52-6c2e-4b8a-9d61-2f1d5c7e9a10';
const BETO = '9b2d7c1e-4f3a-4e6b-8a5d-1c2b3a4d5e6f';
const { logger, lineas } = crearLoggerDePrueba();
let pool;
let url;
let cerrar;
let compuerta = Promise.resolve();
let fallarElProximo = false;

before(async () => {
  pool = await baseDeTestLimpia(MIGRACIONES);
  const app = express();
  app.use(contextoDePedido);
  app.use(express.json());
  app.use((req, res, next) => {
    if (req.headers['x-usuario']) req.usuario = { id: req.headers['x-usuario'], rol: 'pasajero' };
    next();
  });
  app.post('/efectos', exigirIdempotencia({ store: crearStoreIdempotenciaPg(pool), operacion: 'crear-efecto', logger }), async (req, res) => {
    if (req.body.rechazar) throw crearErrorHttp(409, 'TRANSICION_INVALIDA', 'El estado actual no lo permite');
    if (fallarElProximo) {
      fallarElProximo = false;
      throw new Error('falla de prueba');
    }
    await compuerta;
    const { rows: [fila] } = await pool.query('INSERT INTO efectos_de_prueba (nombre) VALUES ($1) RETURNING id', [req.body.nombre]);
    res.status(201).json({ id: fila.id, nombre: req.body.nombre });
  });
  app.use(crearManejadorDeErrores({ mapa: {}, logger }));
  ({ url, cerrar } = await levantar(app));
});

beforeEach(() => pool.query('TRUNCATE idempotencia, efectos_de_prueba'));

after(async () => {
  await cerrar();
  await pool.end();
});

function enviar(cuerpo, { clave = 'clave-de-prueba-1', usuario } = {}) {
  const encabezados = { 'Content-Type': 'application/json' };
  if (clave !== null) encabezados['Idempotency-Key'] = clave;
  if (usuario) encabezados['X-Usuario'] = usuario;
  return fetch(`${url}/efectos`, { method: 'POST', headers: encabezados, body: JSON.stringify(cuerpo) });
}

async function contar(tabla) {
  const { rows: [{ cantidad }] } = await pool.query(`SELECT count(*)::int AS cantidad FROM ${tabla}`);
  return cantidad;
}

test('la misma clave dos veces produce el efecto una sola vez y repite la respuesta', async () => {
  const primera = await enviar({ nombre: 'viaje' }, { usuario: ANA });
  const segunda = await enviar({ nombre: 'viaje' }, { usuario: ANA });

  assert.equal(primera.status, 201);
  assert.equal(segunda.status, 201);
  assert.deepEqual(await segunda.json(), await primera.json());
  assert.equal(await contar('efectos_de_prueba'), 1);
  assert.ok(lineas.some((linea) => linea.mensaje === 'Respuesta repetida por idempotencia' && linea.operacion === 'crear-efecto'));
});

test('la misma clave con otro cuerpo responde 422 sin ejecutar', async () => {
  await enviar({ nombre: 'viaje' }, { usuario: ANA });
  const otra = await enviar({ nombre: 'otro viaje' }, { usuario: ANA });

  assert.equal(otra.status, 422);
  assert.equal((await otra.json()).error.codigo, 'IDEMPOTENCIA_CLAVE_REUTILIZADA');
  assert.equal(await contar('efectos_de_prueba'), 1);
});

test('diez pedidos simultáneos con la misma clave: uno ejecuta y nueve reciben 409', async () => {
  let abrir;
  compuerta = new Promise((resolve) => { abrir = resolve; });
  const porSiDosQuedanTrabados = setTimeout(abrir, 3000);
  let respondidos = 0;
  const pedidos = Array.from({ length: 10 }, async () => {
    const respuesta = await enviar({ nombre: 'viaje' }, { usuario: ANA });
    respondidos += 1;
    if (respondidos === 9) abrir();
    return respuesta;
  });

  const respuestas = await Promise.all(pedidos);
  clearTimeout(porSiDosQuedanTrabados);
  compuerta = Promise.resolve();

  const estados = respuestas.map((respuesta) => respuesta.status).sort();
  assert.deepEqual(estados, [201, 409, 409, 409, 409, 409, 409, 409, 409, 409]);
  const codigos = await Promise.all(respuestas.filter((r) => r.status === 409).map(async (r) => (await r.json()).error.codigo));
  assert.ok(codigos.every((codigo) => codigo === 'IDEMPOTENCIA_EN_PROCESO'));
  assert.equal(await contar('efectos_de_prueba'), 1);
  const { rows } = await pool.query('SELECT estado, codigo_http FROM idempotencia');
  assert.deepEqual(rows, [{ estado: 'completada', codigo_http: 201 }]);
});

test('sin clave responde 400 CLAVE_IDEMPOTENCIA_REQUERIDA y con formato inválido 400 VALIDACION_FALLIDA', async () => {
  const sinClave = await enviar({ nombre: 'viaje' }, { clave: null });
  const corta = await enviar({ nombre: 'viaje' }, { clave: 'corta' });
  const conInyeccion = await enviar({ nombre: 'viaje' }, { clave: "x' OR '1'='1" });

  assert.equal(sinClave.status, 400);
  assert.equal((await sinClave.json()).error.codigo, 'CLAVE_IDEMPOTENCIA_REQUERIDA');
  for (const respuesta of [corta, conInyeccion]) {
    const { error } = await respuesta.json();
    assert.equal(respuesta.status, 400);
    assert.equal(error.codigo, 'VALIDACION_FALLIDA');
    assert.equal(error.detalles[0].campo, 'headers.idempotency-key');
  }
  assert.equal(await contar('idempotencia'), 0);
  assert.equal(await contar('efectos_de_prueba'), 0);
});

test('sin usuario la clave se guarda con el uuid nulo y cada usuario tiene sus propias claves', async () => {
  await enviar({ nombre: 'registro' });
  await enviar({ nombre: 'registro' }, { usuario: ANA });
  await enviar({ nombre: 'registro' }, { usuario: BETO });

  const { rows } = await pool.query('SELECT usuario_id FROM idempotencia ORDER BY usuario_id');
  assert.deepEqual(rows.map((fila) => fila.usuario_id), [USUARIO_ANONIMO, ANA, BETO].sort());
  assert.equal(await contar('efectos_de_prueba'), 3);
});

test('un error 5xx libera la clave y el reintento con la misma clave ejecuta', async () => {
  fallarElProximo = true;
  const fallida = await enviar({ nombre: 'viaje' }, { usuario: ANA });
  assert.equal(fallida.status, 500);
  assert.equal(await contar('idempotencia'), 0);

  const reintento = await enviar({ nombre: 'viaje' }, { usuario: ANA });

  assert.equal(reintento.status, 201);
  assert.equal(await contar('efectos_de_prueba'), 1);
});

test('una respuesta 4xx se guarda y se repite igual', async () => {
  const primera = await enviar({ nombre: 'viaje', rechazar: true }, { usuario: ANA });
  const segunda = await enviar({ nombre: 'viaje', rechazar: true }, { usuario: ANA });

  assert.equal(primera.status, 409);
  assert.equal(segunda.status, 409);
  assert.deepEqual(await segunda.json(), await primera.json());
});
