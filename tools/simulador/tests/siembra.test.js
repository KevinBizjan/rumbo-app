import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { prepararBaseDeTest } from '@rumbo/shared/db.js';
import { idDeChofer, idDePasajero } from '../src/identidades.js';
import { limpiarViajesSimulados, sembrarChoferes } from '../src/siembra.js';

const MIGRACIONES_TRIPS = path.join(import.meta.dirname, '..', '..', '..', 'services', 'trips', 'src', 'infra', 'db', 'migraciones');
let pool;

before(async () => {
  pool = await prepararBaseDeTest(process.env.TRIPS_TEST_DATABASE_URL, MIGRACIONES_TRIPS);
});

beforeEach(async () => {
  await pool.query('TRUNCATE notificaciones, cobros, ofertas, viajes, idempotencia, choferes CASCADE');
});

after(() => pool.end());

async function crearViaje(pasajeroId) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO viajes (id, pasajero_id, estado, origen_lat, origen_lng, destino_lat, destino_lng,
                         distancia_est_m, duracion_est_s, precio_estimado_cent)
     VALUES ($1, $2, 'solicitado', -27.45, -58.98, -27.46, -58.97, 1800, 216, 300000)`,
    [id, pasajeroId],
  );
  return id;
}

async function ofrecer(viajeId, choferId) {
  await pool.query(
    "INSERT INTO ofertas (id, viaje_id, chofer_id, orden, oleada, estado, vence_en) VALUES ($1, $2, $3, 1, 1, 'pendiente', now())",
    [randomUUID(), viajeId, choferId],
  );
}

test('sembrar deja a los choferes habilitados y disponibles y repetirlo no duplica nada', async () => {
  const choferes = [{ id: idDeChofer(1) }, { id: idDeChofer(2) }];
  await sembrarChoferes(pool, choferes);
  await pool.query('UPDATE choferes SET disponible = false, habilitado = false');

  await sembrarChoferes(pool, choferes);

  const { rows } = await pool.query('SELECT usuario_id, habilitado, disponible FROM choferes ORDER BY usuario_id');
  assert.deepEqual(rows, choferes.map(({ id }) => ({ usuario_id: id, habilitado: true, disponible: true })));
});

test('limpiar borra los viajes y las ofertas de los pasajeros simulados y no toca los de nadie más', async () => {
  const chofer = idDeChofer(1);
  await sembrarChoferes(pool, [{ id: chofer }]);
  const simulado = await crearViaje(idDePasajero(1));
  const ajeno = await crearViaje(randomUUID());
  await ofrecer(simulado, chofer);
  await ofrecer(ajeno, chofer);

  await limpiarViajesSimulados(pool);

  const { rows: viajes } = await pool.query('SELECT id FROM viajes');
  const { rows: ofertas } = await pool.query('SELECT viaje_id FROM ofertas');
  assert.deepEqual(viajes, [{ id: ajeno }]);
  assert.deepEqual(ofertas, [{ viaje_id: ajeno }]);
});
