import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, test } from 'node:test';
import { baseLimpia, cerrarBase } from '../contratos/base-pg.js';

const DIEZ = '2026-10-02T10:00:00.000Z';
const ONCE = '2026-10-02T11:00:00.000Z';
const DOCE = '2026-10-02T12:00:00.000Z';
const TRECE = '2026-10-02T13:00:00.000Z';
let base;

beforeEach(async () => {
  base = await baseLimpia();
});

after(() => cerrarBase());

async function insertarChofer() {
  const usuarioId = randomUUID();
  await base.query("INSERT INTO choferes (usuario_id, nombre, patente, modelo) VALUES ($1, 'Ana', 'AB123CD', 'Etios')", [usuarioId]);
  return usuarioId;
}

async function insertarViaje({ choferId = null, estado = 'solicitado', programadoPara = null, ventana = null, distanciaEstM = 1800 } = {}) {
  const id = randomUUID();
  await base.query(
    `INSERT INTO viajes (id, pasajero_id, chofer_id, estado, origen_lat, origen_lng, destino_lat, destino_lng,
       distancia_est_m, duracion_est_s, precio_estimado_cent, programado_para, ventana)
     VALUES ($1, $2, $3, $4, -27.45, -58.98, -27.46, -58.97, $5, 216, 366000, $6,
       CASE WHEN $7::timestamptz IS NULL THEN NULL ELSE tstzrange($7::timestamptz, $8::timestamptz) END)`,
    [id, randomUUID(), choferId, estado, distanciaEstM, programadoPara, ventana?.[0] ?? null, ventana?.[1] ?? null],
  );
  return id;
}

const UN_ACTIVO = { code: '23505', constraint: 'viajes_un_activo_por_chofer' };
const SOLAPADO = { code: '23P01', constraint: 'viajes_sin_solapamiento' };

test('la base rechaza dos viajes en curso del mismo chofer', async () => {
  const choferId = await insertarChofer();
  await insertarViaje({ choferId, estado: 'en_curso', ventana: [DIEZ, ONCE] });

  await assert.rejects(insertarViaje({ choferId, estado: 'en_curso', ventana: [DOCE, TRECE] }), UN_ACTIVO);
});

test('la base rechaza un viaje en camino y otro en curso del mismo chofer', async () => {
  const choferId = await insertarChofer();
  await insertarViaje({ choferId, estado: 'chofer_en_camino', ventana: [DIEZ, ONCE] });

  await assert.rejects(insertarViaje({ choferId, estado: 'en_curso', ventana: [DOCE, TRECE] }), UN_ACTIVO);
});

test('la base rechaza dos viajes inmediatos asignados al mismo chofer', async () => {
  const choferId = await insertarChofer();
  await insertarViaje({ choferId, estado: 'asignado', ventana: [DIEZ, ONCE] });

  await assert.rejects(insertarViaje({ choferId, estado: 'asignado', ventana: [DOCE, TRECE] }), UN_ACTIVO);
});

test('la base rechaza dos programados del mismo chofer con ventanas solapadas', async () => {
  const choferId = await insertarChofer();
  await insertarViaje({ choferId, estado: 'asignado', programadoPara: DIEZ, ventana: [DIEZ, DOCE] });

  await assert.rejects(
    insertarViaje({ choferId, estado: 'asignado', programadoPara: ONCE, ventana: [ONCE, TRECE] }),
    SOLAPADO,
  );
});

test('la base acepta programados contiguos y programados de choferes distintos con la misma ventana', async () => {
  const choferId = await insertarChofer();
  const otroChoferId = await insertarChofer();

  await insertarViaje({ choferId, estado: 'asignado', programadoPara: DIEZ, ventana: [DIEZ, ONCE] });
  await insertarViaje({ choferId, estado: 'asignado', programadoPara: ONCE, ventana: [ONCE, DOCE] });
  await insertarViaje({ choferId: otroChoferId, estado: 'asignado', programadoPara: DIEZ, ventana: [DIEZ, ONCE] });

  const { rows: [{ cantidad }] } = await base.query('SELECT count(*)::int AS cantidad FROM viajes');
  assert.equal(cantidad, 3);
});

test('la base rechaza un viaje en curso que pisa la ventana de un programado asignado', async () => {
  const choferId = await insertarChofer();
  await insertarViaje({ choferId, estado: 'asignado', programadoPara: DIEZ, ventana: [DIEZ, DOCE] });

  await assert.rejects(insertarViaje({ choferId, estado: 'en_curso', ventana: [ONCE, TRECE] }), SOLAPADO);
});

test('un viaje cancelado o finalizado no ocupa al chofer ni su ventana', async () => {
  const choferId = await insertarChofer();
  await insertarViaje({ choferId, estado: 'cancelado_pasajero', ventana: [DIEZ, ONCE] });
  await insertarViaje({ choferId, estado: 'finalizado', ventana: [DIEZ, ONCE] });

  const activo = await insertarViaje({ choferId, estado: 'en_curso', ventana: [DIEZ, ONCE] });

  assert.ok(activo);
});

test('la base rechaza un viaje asignado sin chofer o sin ventana', async () => {
  const choferId = await insertarChofer();

  await assert.rejects(insertarViaje({ estado: 'asignado', ventana: [DIEZ, ONCE] }), { code: '23514', constraint: 'viajes_activo_tiene_chofer' });
  await assert.rejects(insertarViaje({ choferId, estado: 'en_curso' }), { code: '23514', constraint: 'viajes_activo_tiene_chofer' });
});

test('la base rechaza un viaje programado sin la hora pedida', async () => {
  await assert.rejects(insertarViaje({ estado: 'programado' }), { code: '23514', constraint: 'viajes_programado_coherente' });
});

test('la base rechaza una distancia estimada de cero', async () => {
  await assert.rejects(insertarViaje({ distanciaEstM: 0 }), { code: '23514' });
});

test('la base rechaza un segundo cobro para el mismo viaje', async () => {
  const viajeId = await insertarViaje();
  const insertarCobro = () => base.query(
    "INSERT INTO cobros (id, viaje_id, monto_cent, estado, referencia) VALUES ($1, $2, 100, 'aprobado', 'ref')",
    [randomUUID(), viajeId],
  );
  await insertarCobro();

  await assert.rejects(insertarCobro(), { code: '23505', constraint: 'cobros_viaje_id_key' });
});

test('la base rechaza un chofer con dos ofertas para el mismo viaje', async () => {
  const choferId = await insertarChofer();
  const viajeId = await insertarViaje();
  const insertarOferta = () => base.query(
    "INSERT INTO ofertas (id, viaje_id, chofer_id, orden, oleada, estado) VALUES ($1, $2, $3, 1, 1, 'en_espera')",
    [randomUUID(), viajeId, choferId],
  );
  await insertarOferta();

  await assert.rejects(insertarOferta(), { code: '23505' });
});

test('dos asignaciones simultáneas del mismo chofer a dos viajes: la base deja pasar una sola', async () => {
  const choferId = await insertarChofer();
  const primero = await insertarViaje();
  const segundo = await insertarViaje();
  const asignar = (viajeId) => base.query(
    `UPDATE viajes SET chofer_id = $2, estado = 'asignado', ventana = tstzrange($3::timestamptz, $4::timestamptz)
     WHERE id = $1`,
    [viajeId, choferId, DIEZ, ONCE],
  );

  const resultados = await Promise.allSettled([asignar(primero), asignar(segundo)]);

  assert.deepEqual(resultados.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
  const { rows: [{ cantidad }] } = await base.query("SELECT count(*)::int AS cantidad FROM viajes WHERE chofer_id = $1", [choferId]);
  assert.equal(cantidad, 1);
});
