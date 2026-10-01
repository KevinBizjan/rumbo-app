import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { crearLogger } from './logger.js';

const PATRON_MIGRACION = /^\d{3}_.+\.sql$/;

export function crearPool({ url, logger }) {
  // Sin tope de conexión, un pedido queda colgado si la base no contesta.
  const pool = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 5000 });
  pool.on('error', (error) => logger.error('Falló una conexión inactiva de la base', { error }));
  return pool;
}

export async function migrar(pool, carpeta) {
  const archivos = await listarMigraciones(carpeta);
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    // Dos migradores a la vez sobre la misma base se esperan en vez de aplicar dos veces.
    await cliente.query("SELECT pg_advisory_xact_lock(hashtext('schema_migrations'))");
    await cliente.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      nombre      text PRIMARY KEY,
      aplicada_en timestamptz NOT NULL DEFAULT now()
    )`);
    const aplicadas = await leerAplicadas(cliente);
    const pendientes = archivos.filter((nombre) => !aplicadas.has(nombre));
    for (const nombre of pendientes) {
      await cliente.query(await readFile(path.join(carpeta, nombre), 'utf8'));
      await cliente.query('INSERT INTO schema_migrations (nombre) VALUES ($1)', [nombre]);
    }
    await cliente.query('COMMIT');
    return pendientes;
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  } finally {
    cliente.release();
  }
}

export async function migracionesPendientes(pool, carpeta) {
  const archivos = await listarMigraciones(carpeta);
  const aplicadas = await leerAplicadas(pool);
  return archivos.filter((nombre) => !aplicadas.has(nombre));
}

export async function prepararBaseDeTest(url, carpeta) {
  const pool = crearPool({ url, logger: crearLogger({ nivel: 'error' }) });
  await migrar(pool, carpeta);
  return pool;
}

async function listarMigraciones(carpeta) {
  const nombres = await readdir(carpeta);
  return nombres.filter((nombre) => PATRON_MIGRACION.test(nombre)).sort();
}

async function leerAplicadas(consultor) {
  const { rows: [{ existe }] } = await consultor.query("SELECT to_regclass('schema_migrations') IS NOT NULL AS existe");
  if (!existe) return new Set();
  const { rows } = await consultor.query('SELECT nombre FROM schema_migrations');
  return new Set(rows.map((fila) => fila.nombre));
}
