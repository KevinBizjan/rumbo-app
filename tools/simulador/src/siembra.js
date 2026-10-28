import { patronPasajero } from './identidades.js';

// Borra solo lo que dejaron corridas anteriores de los pasajeros simulados, para empezar siempre con el mismo volumen.
export async function limpiarViajesSimulados(pool) {
  const viajesSimulados = 'SELECT id FROM viajes WHERE pasajero_id::text LIKE $1';
  await pool.query(`DELETE FROM notificaciones WHERE viaje_id IN (${viajesSimulados})`, [patronPasajero]);
  await pool.query(`DELETE FROM cobros WHERE viaje_id IN (${viajesSimulados})`, [patronPasajero]);
  await pool.query(`DELETE FROM ofertas WHERE viaje_id IN (${viajesSimulados})`, [patronPasajero]);
  await pool.query('DELETE FROM viajes WHERE pasajero_id::text LIKE $1', [patronPasajero]);
  await pool.query('DELETE FROM idempotencia WHERE usuario_id::text LIKE $1', [patronPasajero]);
}

export async function sembrarChoferes(pool, choferes) {
  await pool.query(
    `INSERT INTO choferes (usuario_id, nombre, patente, modelo, habilitado, disponible)
     SELECT id, 'Chofer simulado ' || id, 'SIM' || left(id::text, 4), 'Simulado', true, true
     FROM unnest($1::uuid[]) AS id
     ON CONFLICT (usuario_id) DO UPDATE SET habilitado = true, disponible = true`,
    [choferes.map((chofer) => chofer.id)],
  );
}
