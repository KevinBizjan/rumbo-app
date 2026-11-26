import assert from 'node:assert/strict';
import { setTimeout as esperar } from 'node:timers/promises';
import { after, before, test } from 'node:test';
import {
  comoChofer, crearCliente, esperarHasta, levantarTrips, sembrarChofer, sembrarOferta, sembrarViaje, USUARIOS, verificarConsistencia,
} from '../ayudas.js';

const { choferA, choferB } = USUARIOS;
const RONDAS = 40;
const VIDA_DE_LA_OFERTA_MS = 80;
let trips;
let cliente;

before(async () => {
  trips = await levantarTrips({ variables: { WORKER_INTERVALO_MS: '1' } });
  cliente = crearCliente(trips.url);
  await trips.reiniciar();
  await sembrarChofer(trips.base, { id: choferA.id, disponible: true });
  await sembrarChofer(trips.base, { id: choferB.id, disponible: true });
});

after(() => trips.cerrar());

async function ofertasSinProcesar(viajeId) {
  const { rows: [{ cantidad }] } = await trips.base.query(
    "SELECT count(*)::int AS cantidad FROM ofertas WHERE viaje_id = $1 AND estado = 'pendiente' AND vence_en <= now()",
    [viajeId],
  );
  return cantidad;
}

test('aceptar justo cuando la oferta vence: gana la aceptación o gana el vencimiento, nunca los dos', async () => {
  const resultados = { aceptada: 0, vencida: 0 };

  for (let ronda = 0; ronda < RONDAS; ronda++) {
    // TRUNCATE pide un bloqueo exclusivo de tabla y se cruza con el worker: se lo detiene mientras se reinician los datos.
    await Promise.all(trips.workers.map((worker) => worker.detener()));
    await trips.base.query('TRUNCATE notificaciones, ofertas, cobros, viajes');
    const viaje = await sembrarViaje(trips.base);
    const venceEn = new Date(Date.now() + VIDA_DE_LA_OFERTA_MS);
    await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferA.id, venceEn });
    await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferB.id, orden: 2, oleada: 2, estado: 'en_espera', venceEn: null });
    trips.workers.forEach((worker) => worker.iniciar());

    const desfase = -45 + ronda;
    await esperar(Math.max(0, venceEn.getTime() + desfase - Date.now()));
    const respuesta = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: comoChofer(choferA.id) });
    await esperarHasta(async () => (await ofertasSinProcesar(viaje.id)) === 0);

    const { rows: [final] } = await trips.base.query('SELECT estado, chofer_id FROM viajes WHERE id = $1', [viaje.id]);
    const { rows: ofertas } = await trips.base.query('SELECT estado FROM ofertas ORDER BY orden');
    const estados = ofertas.map((oferta) => oferta.estado);
    if (respuesta.estado === 200) {
      resultados.aceptada++;
      assert.deepEqual(final, { estado: 'asignado', chofer_id: choferA.id }, `ronda ${ronda}`);
      assert.deepEqual(estados, ['aceptada', 'cancelada'], `ronda ${ronda}: la segunda oleada no puede quedar viva`);
    } else {
      resultados.vencida++;
      assert.deepEqual([respuesta.estado, respuesta.cuerpo.error.codigo], [409, 'OFERTA_INVALIDA'], `ronda ${ronda}`);
      assert.deepEqual(final, { estado: 'solicitado', chofer_id: null }, `ronda ${ronda}`);
      assert.deepEqual(estados, ['vencida', 'pendiente'], `ronda ${ronda}: el vencimiento promueve la segunda oleada`);
    }
    await verificarConsistencia(trips.base, `ronda ${ronda}`);
  }

  assert.equal(resultados.aceptada + resultados.vencida, RONDAS);
});
