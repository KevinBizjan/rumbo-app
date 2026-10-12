import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearRutaFija } from '../../src/infra/memoria/ruta-fija.js';
import { AHORA, CENTRO, CERCA, LEJOS, PASAJERO, prepararDominio } from './preparar.js';

test('crea un viaje solicitado del pasajero con el precio de la estimación', async () => {
  const { solicitarViaje, estimarViaje, viajes } = prepararDominio();

  const viaje = await solicitarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA });

  const estimacion = await estimarViaje({ origen: CENTRO, destino: CERCA });
  assert.equal(viaje.estado, 'solicitado');
  assert.equal(viaje.pasajeroId, PASAJERO.id);
  assert.equal(viaje.choferId, null);
  assert.equal(viaje.precioEstimadoCent, estimacion.precioEstimadoCent);
  assert.deepEqual([viaje.distanciaEstM, viaje.duracionEstS], [estimacion.distanciaM, estimacion.duracionS]);
  assert.equal(viaje.creadoEn.getTime(), AHORA.getTime());
  assert.deepEqual(await viajes.buscarPorId(viaje.id), viaje);
});

test('aplica las mismas validaciones que la estimación y no guarda nada si fallan', async () => {
  const dominio = prepararDominio();
  const igual = prepararDominio({ ruta: crearRutaFija({ distanciaM: 0, duracionS: 0 }) });

  await assert.rejects(dominio.solicitarViaje({ usuario: PASAJERO, origen: LEJOS, destino: CENTRO }), { codigo: 'FUERA_DE_ZONA' });
  await assert.rejects(igual.solicitarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CENTRO }), { codigo: 'ORIGEN_IGUAL_DESTINO' });

  assert.equal(dominio.tablas.viajes.size, 0);
  assert.equal(igual.tablas.viajes.size, 0);
});

test('dos solicitudes del mismo pasajero crean dos viajes distintos', async () => {
  const { solicitarViaje, tablas } = prepararDominio();

  const primero = await solicitarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA });
  const segundo = await solicitarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA });

  assert.notEqual(primero.id, segundo.id);
  assert.equal(tablas.viajes.size, 2);
});
