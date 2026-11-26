import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatosInvalidos } from '../../src/dominio/errores.js';
import { AHORA, CENTRO, CHOFER_A, CHOFER_B, prepararDominio } from './preparar.js';

const TODO = { desde: new Date(0), hasta: new Date('2100-01-01T00:00:00.000Z') };

test('guarda la última posición del chofer con la hora del reloj', async () => {
  const dominio = prepararDominio();

  await dominio.registrarUbicacion({ choferId: CHOFER_A, ...CENTRO });

  const posicion = await dominio.ubicaciones.posicion({ choferId: CHOFER_A, ahora: AHORA });
  assert.deepEqual(posicion, { ...CENTRO, registradoEn: AHORA });
});

test('un chofer que envía cada 2 s deja un punto de historial cada 6 s, el primero que cumple los 5 s', async () => {
  const dominio = prepararDominio();

  for (let segundos = 0; segundos <= 12; segundos += 2) {
    await dominio.registrarUbicacion({ choferId: CHOFER_A, ...CENTRO });
    dominio.reloj.avanzar(2000);
  }

  const puntos = await dominio.ubicaciones.recorrido({ choferId: CHOFER_A, ...TODO });
  assert.deepEqual(puntos.map((punto) => punto.registradoEn.getTime() - AHORA.getTime()), [0, 6000, 12000]);
});

test('el muestreo de un chofer no afecta al de otro', async () => {
  const dominio = prepararDominio();

  await dominio.registrarUbicacion({ choferId: CHOFER_A, ...CENTRO });
  dominio.reloj.avanzar(1000);
  await dominio.registrarUbicacion({ choferId: CHOFER_B, ...CENTRO });

  assert.equal((await dominio.ubicaciones.recorrido({ choferId: CHOFER_B, ...TODO })).length, 1);
});

test('rechaza una latitud o longitud fuera de rango y no registra nada', async () => {
  const dominio = prepararDominio();

  for (const ubicacion of [{ lat: 91, lng: 0 }, { lat: 0, lng: -181 }, { lat: NaN, lng: 0 }, { lat: '1', lng: 0 }]) {
    await assert.rejects(dominio.registrarUbicacion({ choferId: CHOFER_A, ...ubicacion }), DatosInvalidos);
  }

  assert.equal(await dominio.ubicaciones.posicion({ choferId: CHOFER_A, ahora: AHORA }), null);
  assert.deepEqual(await dominio.ubicaciones.recorrido({ choferId: CHOFER_A, ...TODO }), []);
});
