import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { crearPool, migracionesPendientes, migrar, prepararBaseDeTest } from '../src/db.js';
import { crearLoggerDePrueba } from './ayudas.js';

const URL = process.env.SHARED_TEST_DATABASE_URL;
const MIGRACIONES = path.join(import.meta.dirname, 'fixtures', 'migraciones');
const MIGRACIONES_ROTAS = path.join(import.meta.dirname, 'fixtures', 'migraciones-rotas');
const TODAS = ['001_crear_prueba_a.sql', '002_crear_prueba_b.sql'];
let pool;

async function existeTabla(nombre) {
  const { rows: [{ existe }] } = await pool.query('SELECT to_regclass($1) IS NOT NULL AS existe', [nombre]);
  return existe;
}

before(() => {
  pool = crearPool({ url: URL, logger: crearLoggerDePrueba().logger });
});

beforeEach(async () => {
  await pool.query('DROP TABLE IF EXISTS schema_migrations, prueba_b, prueba_a');
});

after(() => pool.end());

test('el migrador aplica en orden y es idempotente', async () => {
  assert.deepEqual(await migracionesPendientes(pool, MIGRACIONES), TODAS);

  assert.deepEqual(await migrar(pool, MIGRACIONES), TODAS);
  assert.deepEqual(await migrar(pool, MIGRACIONES), []);

  assert.deepEqual(await migracionesPendientes(pool, MIGRACIONES), []);
  const { rows } = await pool.query('SELECT nombre FROM schema_migrations ORDER BY nombre');
  assert.deepEqual(rows.map((fila) => fila.nombre), TODAS);
});

test('si una migración falla no queda ninguna aplicada', async () => {
  await assert.rejects(migrar(pool, MIGRACIONES_ROTAS));

  assert.equal(await existeTabla('prueba_a'), false);
  assert.equal(await existeTabla('schema_migrations'), false);
});

test('dos migradores simultáneos aplican cada archivo una sola vez', async () => {
  const resultados = await Promise.all([migrar(pool, MIGRACIONES), migrar(pool, MIGRACIONES)]);

  assert.deepEqual(resultados.map((aplicadas) => aplicadas.length).sort(), [0, 2]);
  const { rows: [{ cantidad }] } = await pool.query('SELECT count(*)::int AS cantidad FROM schema_migrations');
  assert.equal(cantidad, 2);
});

test('prepararBaseDeTest migra la base y devuelve un pool listo para usar', async () => {
  const poolDeTest = await prepararBaseDeTest(URL, MIGRACIONES);

  await poolDeTest.query('INSERT INTO prueba_a (id) VALUES (1)');
  assert.deepEqual(await migracionesPendientes(poolDeTest, MIGRACIONES), []);
  await poolDeTest.end();
});
