import { parseArgs } from 'node:util';
import { crearPool } from '@rumbo/shared/db.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import argon2 from 'argon2';
import { CHOFERES_CARRERA, leerConfig, urlsDeBase, USUARIOS_PREPARADOS } from './config.js';
import { CLAVE_DE_CARGA, emailDeUsuario, idDeUsuario, numerosDe, patronDeIdsDeCarga } from './lib/identidades.js';

// Mismo costo que usa el servicio de identidad en producción: el login de la carga tiene que pesar lo mismo.
const COSTO_ARGON2 = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };

const USUARIOS = [
  { tipo: 'pasajero', rol: 'pasajero', cantidad: USUARIOS_PREPARADOS },
  { tipo: 'chofer', rol: 'chofer', cantidad: USUARIOS_PREPARADOS },
  { tipo: 'carrera', rol: 'chofer', cantidad: CHOFERES_CARRERA },
];

const escribir = (texto) => process.stdout.write(`${texto}\n`);

async function sembrarUsuarios(pool, hash) {
  for (const { tipo, rol, cantidad } of USUARIOS) {
    const numeros = numerosDe(cantidad);
    await pool.query(
      `INSERT INTO usuarios (id, email, nombre, rol, password_hash)
       SELECT id, email, nombre, $4::text, $5::text FROM unnest($1::uuid[], $2::text[], $3::text[]) AS t(id, email, nombre)
       ON CONFLICT (id) DO UPDATE SET password_hash = EXCLUDED.password_hash, activo = true`,
      [numeros.map((n) => idDeUsuario(tipo, n)), numeros.map((n) => emailDeUsuario(tipo, n)), numeros.map((n) => `Carga ${tipo} ${n}`), rol, hash],
    );
  }
}

async function dejarListosLosChoferesDeCarrera(pool) {
  const numeros = numerosDe(CHOFERES_CARRERA);
  await pool.query(
    `INSERT INTO choferes (usuario_id, nombre, patente, modelo, habilitado, disponible)
     SELECT id, 'Chofer de carrera ' || n, 'CAR' || lpad(n::text, 3, '0'), 'Carga', true, true
     FROM unnest($1::uuid[], $2::int[]) AS t(id, n)
     ON CONFLICT (usuario_id) DO UPDATE SET habilitado = true, disponible = true`,
    [numeros.map((n) => idDeUsuario('carrera', n)), numeros],
  );
}

// Un viaje que quedó asignado en una corrida cortada dejaría a un chofer ocupado en la siguiente.
async function limpiarViajesDeCarga(pool) {
  const patron = patronDeIdsDeCarga('pasajero');
  const viajesDeCarga = 'SELECT id FROM viajes WHERE pasajero_id::text LIKE $1';
  await pool.query(`DELETE FROM notificaciones WHERE viaje_id IN (${viajesDeCarga})`, [patron]);
  await pool.query(`DELETE FROM cobros WHERE viaje_id IN (${viajesDeCarga})`, [patron]);
  await pool.query(`DELETE FROM ofertas WHERE viaje_id IN (${viajesDeCarga})`, [patron]);
  await pool.query('DELETE FROM viajes WHERE pasajero_id::text LIKE $1', [patron]);
  await pool.query('DELETE FROM idempotencia WHERE usuario_id::text LIKE $1', [patron]);
}

async function preparar(destino) {
  const urls = urlsDeBase(destino, process.env);
  const logger = crearLogger({ nivel: 'warn' });
  const identidad = crearPool({ url: urls.identity, logger });
  const viajes = crearPool({ url: urls.trips, logger });
  try {
    const hash = await argon2.hash(CLAVE_DE_CARGA, COSTO_ARGON2);
    await sembrarUsuarios(identidad, hash);
    await dejarListosLosChoferesDeCarrera(viajes);
    await limpiarViajesDeCarga(viajes);
  } finally {
    await Promise.all([identidad.end(), viajes.end()]);
  }
}

try {
  const { values } = parseArgs({ args: process.argv.slice(2), options: { destino: { type: 'string' } }, strict: true });
  const { destino } = leerConfig({ DESTINO: values.destino ?? process.env.DESTINO });
  await preparar(destino);
  escribir(`Datos de carga listos en ${destino}: ${USUARIOS_PREPARADOS} pasajeros, ${USUARIOS_PREPARADOS} choferes y ${CHOFERES_CARRERA} choferes de carrera.`);
} catch (error) {
  escribir(`[falla] ${error.message}`);
  escribir('Uso: node k6/preparar.js [--destino desarrollo|produccion]');
  if (error.code === 'ECONNREFUSED') escribir('No hay una base en esa dirección: levantá el stack (npm run produccion:carga, o docker compose up -d en la raíz).');
  process.exit(1);
}
