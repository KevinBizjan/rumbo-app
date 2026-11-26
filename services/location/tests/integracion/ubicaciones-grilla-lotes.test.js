import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, afterEach, beforeEach, mock, test } from 'node:test';
import { crearLogger } from '@rumbo/shared/logger.js';
import { crearUbicacionesGrillaLotes } from '../../src/infra/db/ubicaciones-grilla-lotes.js';
import { baseLimpia, cerrarBase } from '../contratos/base-pg.js';
import { AHORA, CENTRO, desplazar } from '../ayudas.js';

const FLUSH_MS = 1000;
const TTL_S = 15;

let pool;
let consultas;
let lineasDeLog;
let ubicaciones;

const dejarCorrer = () => new Promise((resolve) => setImmediate(resolve));
const despues = (segundos) => new Date(AHORA.getTime() + segundos * 1000);

function armar({ poolReal = pool } = {}) {
  const logger = crearLogger({ nivel: 'debug', escribir: (linea) => lineasDeLog.push(JSON.parse(linea)) });
  return crearUbicacionesGrillaLotes({ pool: poolReal, logger, celdaM: 1000, ttlS: TTL_S, flushMs: FLUSH_MS });
}

async function contar(tabla) {
  const { rows: [{ cantidad }] } = await pool.query(`SELECT count(*)::int AS cantidad FROM ${tabla}`);
  return cantidad;
}

beforeEach(async () => {
  const base = await baseLimpia();
  consultas = [];
  lineasDeLog = [];
  // El espía cuenta las consultas que el adaptador manda a la base.
  pool = { query: (...argumentos) => { consultas.push(argumentos[0]); return base.query(...argumentos); } };
  ubicaciones = armar();
});

afterEach(() => {
  mock.timers.reset();
});

after(cerrarBase);

test('registrar no toca la base y cada intervalo se escribe todo el buffer con una sola consulta por tabla', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  await ubicaciones.iniciar();
  const lecturasDeArranque = consultas.length;
  const choferes = Array.from({ length: 50 }, () => randomUUID());

  for (const [i, choferId] of choferes.entries()) {
    await ubicaciones.registrar({ choferId, ...desplazar(CENTRO, { esteM: i * 10 }), registradoEn: AHORA, enHistorial: true });
  }
  mock.timers.tick(FLUSH_MS - 1);
  await dejarCorrer();
  assert.equal(consultas.length, lecturasDeArranque);

  mock.timers.tick(1);
  await ubicaciones.vaciar();

  assert.equal(consultas.length - lecturasDeArranque, 2);
  assert.equal(await contar('ultima_ubicacion'), 50);
  assert.equal(await contar('historial_ubicaciones'), 50);
  await ubicaciones.detener();
});

test('la base recibe solo los puntos marcados para el historial y la última posición más nueva de cada chofer', async () => {
  const [choferA, choferB] = [randomUUID(), randomUUID()];
  const masNueva = desplazar(CENTRO, { norteM: 300 });
  await ubicaciones.registrar({ choferId: choferA, ...CENTRO, registradoEn: AHORA, enHistorial: true });
  await ubicaciones.registrar({ choferId: choferA, ...desplazar(CENTRO, { norteM: 100 }), registradoEn: despues(2), enHistorial: false });
  await ubicaciones.registrar({ choferId: choferA, ...masNueva, registradoEn: despues(6), enHistorial: true });
  await ubicaciones.registrar({ choferId: choferA, ...desplazar(CENTRO, { norteM: 200 }), registradoEn: despues(4), enHistorial: false });
  await ubicaciones.registrar({ choferId: choferB, ...CENTRO, registradoEn: AHORA, enHistorial: false });

  await ubicaciones.vaciar();

  const { rows: ultimas } = await pool.query('SELECT chofer_id, lat, lng, registrado_en FROM ultima_ubicacion ORDER BY chofer_id');
  const { rows: historial } = await pool.query('SELECT chofer_id, registrado_en FROM historial_ubicaciones ORDER BY registrado_en');
  assert.deepEqual(ultimas.find((fila) => fila.chofer_id === choferA), { chofer_id: choferA, ...masNueva, registrado_en: despues(6) });
  assert.equal(ultimas.length, 2);
  assert.deepEqual(historial, [
    { chofer_id: choferA, registrado_en: AHORA },
    { chofer_id: choferA, registrado_en: despues(6) },
  ]);
});

test('un lote atrasado no pisa en la base una posición más nueva', async () => {
  const choferId = randomUUID();
  await ubicaciones.registrar({ choferId, ...CENTRO, registradoEn: despues(10), enHistorial: false });
  await ubicaciones.vaciar();

  const otra = armar();
  await otra.registrar({ choferId, ...desplazar(CENTRO, { norteM: 500 }), registradoEn: AHORA, enHistorial: false });
  await otra.vaciar();

  const { rows: [fila] } = await pool.query('SELECT lat, lng, registrado_en FROM ultima_ubicacion WHERE chofer_id = $1', [choferId]);
  assert.deepEqual(fila, { ...CENTRO, registrado_en: despues(10) });
});

test('detener vacía el buffer: lo registrado y no escrito todavía queda en la base', async () => {
  const choferId = randomUUID();
  await ubicaciones.iniciar();
  await ubicaciones.registrar({ choferId, ...CENTRO, registradoEn: AHORA, enHistorial: true });
  assert.equal(await contar('historial_ubicaciones'), 0);

  await ubicaciones.detener();

  assert.equal(await contar('historial_ubicaciones'), 1);
  assert.equal(await contar('ultima_ubicacion'), 1);
});

test('al arrancar la grilla se rellena desde ultima_ubicacion', async () => {
  const [cerca, lejos] = [randomUUID(), randomUUID()];
  const puesto = desplazar(CENTRO, { esteM: 200 });
  await pool.query(
    `INSERT INTO ultima_ubicacion (chofer_id, lat, lng, registrado_en) VALUES ($1, $2, $3, $4), ($5, $6, $7, $8)`,
    [cerca, puesto.lat, puesto.lng, AHORA, lejos, CENTRO.lat, CENTRO.lng, new Date(AHORA.getTime() - (TTL_S + 1) * 1000)],
  );
  const reiniciado = armar();
  assert.deepEqual(await reiniciado.cercanos({ ...CENTRO, radioM: 5000, limite: 10, ahora: AHORA }), []);

  await reiniciado.iniciar();

  const candidatos = await reiniciado.cercanos({ ...CENTRO, radioM: 5000, limite: 10, ahora: AHORA });
  assert.deepEqual(candidatos.map((candidato) => candidato.choferId), [cerca]);
  assert.deepEqual(await reiniciado.posicion({ choferId: cerca, ahora: AHORA }), { ...puesto, registradoEn: AHORA });
  await reiniciado.detener();
});

test('si la base falla al escribir un lote se registra el error y el lote siguiente se escribe', async () => {
  const choferId = randomUUID();
  const real = pool;
  let fallar = true;
  const conFalla = { query: (...argumentos) => (fallar ? Promise.reject(new Error('base caída')) : real.query(...argumentos)) };
  const ubicacionesConFalla = armar({ poolReal: conFalla });

  await ubicacionesConFalla.registrar({ choferId, ...CENTRO, registradoEn: AHORA, enHistorial: true });
  await ubicacionesConFalla.vaciar();
  fallar = false;
  await ubicacionesConFalla.registrar({ choferId, ...CENTRO, registradoEn: despues(2), enHistorial: true });
  await ubicacionesConFalla.vaciar();

  const errores = lineasDeLog.filter((linea) => linea.nivel === 'error');
  assert.equal(errores.length, 1);
  assert.equal(errores[0].puntosHistorial, 1);
  assert.equal(await contar('historial_ubicaciones'), 1);
  assert.deepEqual(await ubicacionesConFalla.posicion({ choferId, ahora: despues(2) }), { ...CENTRO, registradoEn: despues(2) });
});

test('si no se puede leer ultima_ubicacion al arrancar se avisa y la grilla empieza vacía', async () => {
  const sinEsquema = { query: () => Promise.reject(new Error('relation "ultima_ubicacion" does not exist')) };
  const arrancada = armar({ poolReal: sinEsquema });

  await arrancada.iniciar();

  assert.equal(lineasDeLog.filter((linea) => linea.nivel === 'warn').length, 1);
  assert.deepEqual(await arrancada.cercanos({ ...CENTRO, radioM: 5000, limite: 10, ahora: AHORA }), []);
  await arrancada.detener();
});
