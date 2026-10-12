import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearRutaFija } from '../../src/infra/memoria/ruta-fija.js';
import { CENTRO, CERCA, LEJOS, prepararDominio, TARIFA, ZONA } from './preparar.js';

test('estima distancia, duración y precio con la tarifa vigente', async () => {
  const { estimarViaje } = prepararDominio({ ruta: crearRutaFija({ distanciaM: 1800, duracionS: 216 }) });

  const estimacion = await estimarViaje({ origen: CENTRO, destino: CERCA });

  assert.deepEqual(estimacion, { distanciaM: 1800, duracionS: 216, precioEstimadoCent: 150000 + 162000 + 54000 });
});

test('un viaje de distancia cero se rechaza con ORIGEN_IGUAL_DESTINO', async () => {
  const { estimarViaje } = prepararDominio({ ruta: crearRutaFija({ distanciaM: 0, duracionS: 0 }) });

  await assert.rejects(estimarViaje({ origen: CENTRO, destino: CENTRO }), { codigo: 'ORIGEN_IGUAL_DESTINO' });
});

test('un origen fuera de toda zona activa se rechaza con FUERA_DE_ZONA', async () => {
  const { estimarViaje } = prepararDominio();

  await assert.rejects(estimarViaje({ origen: LEJOS, destino: CENTRO }), { codigo: 'FUERA_DE_ZONA' });
});

test('el destino no se valida contra las zonas', async () => {
  const { estimarViaje } = prepararDominio({ ruta: crearRutaFija({ distanciaM: 40000, duracionS: 4800 }) });

  const estimacion = await estimarViaje({ origen: CENTRO, destino: LEJOS });

  assert.equal(estimacion.distanciaM, 40000);
});

test('una zona desactivada deja de aceptar orígenes', async () => {
  const { estimarViaje } = prepararDominio({ zonas: [{ ...ZONA, activa: false }] });

  await assert.rejects(estimarViaje({ origen: CENTRO, destino: CERCA }), { codigo: 'FUERA_DE_ZONA' });
});

test('la distancia máxima se acepta y un metro más se rechaza con VIAJE_EXCEDE_MAXIMO', async () => {
  const enElLimite = prepararDominio({ ruta: crearRutaFija({ distanciaM: TARIFA.distanciaMaxM, duracionS: 6000 }) });
  const pasado = prepararDominio({ ruta: crearRutaFija({ distanciaM: TARIFA.distanciaMaxM + 1, duracionS: 6000 }) });

  assert.ok((await enElLimite.estimarViaje({ origen: CENTRO, destino: CERCA })).precioEstimadoCent > 0);
  await assert.rejects(pasado.estimarViaje({ origen: CENTRO, destino: CERCA }), { codigo: 'VIAJE_EXCEDE_MAXIMO' });
});

test('sin tarifa configurada no se cotiza y responde SERVICIO_NO_DISPONIBLE', async () => {
  const { estimarViaje } = prepararDominio({ tarifa: null });

  await assert.rejects(estimarViaje({ origen: CENTRO, destino: CERCA }), { codigo: 'SERVICIO_NO_DISPONIBLE' });
});
