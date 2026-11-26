import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import { crearRelojManual } from '../../src/infra/memoria/reloj-manual.js';
import {
  CENTRO, CERCA, crearCliente, esperarHasta, levantarTrips, sembrarChofer, tokenDe, ubicarChofer, USUARIOS,
} from '../ayudas.js';

const { pasajeroA, choferA, choferB } = USUARIOS;
const TTL_MS = 20_000;
let trips;
let cliente;
let reloj;
let ubicaciones;

before(async () => {
  reloj = crearRelojManual(new Date('2026-10-01T12:00:00.000Z'));
  ubicaciones = crearClienteUbicacionesMemoria();
  trips = await levantarTrips({
    externos: { reloj, ubicaciones },
    variables: { OFERTA_TTL_S: '20', OLEADA_TAMANO: '1', WORKER_INTERVALO_MS: '10' },
  });
  cliente = crearCliente(trips.url);
});

beforeEach(async () => {
  await trips.reiniciar();
  await sembrarChofer(trips.base, { id: choferA.id, disponible: true });
  await sembrarChofer(trips.base, { id: choferB.id, disponible: true });
  ubicarChofer(ubicaciones, choferA.id, 1);
  ubicarChofer(ubicaciones, choferB.id, 2);
});

after(() => trips.cerrar());

async function estadoDelViaje(viajeId) {
  const { rows: [{ estado }] } = await trips.base.query('SELECT estado FROM viajes WHERE id = $1', [viajeId]);
  return estado;
}

async function estadosDeLasOfertas() {
  const { rows } = await trips.base.query('SELECT chofer_id, estado FROM ofertas ORDER BY orden');
  return rows.map((fila) => `${fila.chofer_id.slice(-2)}:${fila.estado}`);
}

test('las ofertas vencen solas: pasan a la siguiente oleada y luego a sin_choferes_disponibles sin que nadie llame', async () => {
  const solicitud = await cliente.pedir('POST', '/viajes', { token: tokenDe(pasajeroA), cuerpo: { origen: CENTRO, destino: CERCA } });
  const viajeId = solicitud.cuerpo.id;
  assert.equal(solicitud.cuerpo.estado, 'solicitado');
  assert.deepEqual(await estadosDeLasOfertas(), ['21:pendiente', '22:en_espera']);

  trips.workers.forEach((worker) => worker.iniciar());
  reloj.avanzar(TTL_MS);
  await esperarHasta(async () => (await estadosDeLasOfertas()).join() === '21:vencida,22:pendiente');

  assert.equal(await estadoDelViaje(viajeId), 'solicitado');
  const primera = await cliente.pedir('GET', '/choferes/yo/ofertas', { token: tokenDe(choferA) });
  const segunda = await cliente.pedir('GET', '/choferes/yo/ofertas', { token: tokenDe(choferB) });
  assert.deepEqual(primera.cuerpo.items, []);
  assert.deepEqual(segunda.cuerpo.items.map((oferta) => oferta.viajeId), [viajeId]);
  assert.equal(new Date(segunda.cuerpo.items[0].venceEn).getTime(), reloj.ahora().getTime() + TTL_MS);

  reloj.avanzar(TTL_MS);
  await esperarHasta(async () => (await estadoDelViaje(viajeId)) === 'sin_choferes_disponibles');
  // El aviso sale después del commit: el estado se ve un instante antes que la notificación.
  await esperarHasta(async () => (await trips.base.query('SELECT 1 FROM notificaciones')).rowCount === 1);

  assert.deepEqual(await estadosDeLasOfertas(), ['21:vencida', '22:vencida']);
  const avisos = await trips.base.query('SELECT usuario_id, tipo FROM notificaciones');
  assert.deepEqual(avisos.rows, [{ usuario_id: pasajeroA.id, tipo: 'sin_choferes_disponibles' }]);
  const tarde = await cliente.pedir('POST', `/viajes/${viajeId}/aceptar`, { token: tokenDe(choferB) });
  assert.equal(tarde.estado, 409);
  assert.equal(tarde.cuerpo.error.codigo, 'VIAJE_NO_DISPONIBLE');
});
