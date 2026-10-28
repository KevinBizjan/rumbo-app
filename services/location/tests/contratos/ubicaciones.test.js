import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { crearLogger } from '@rumbo/shared/logger.js';
import { crearUbicacionesGrillaLotes } from '../../src/infra/db/ubicaciones-grilla-lotes.js';
import { crearUbicacionesPgIngenuo } from '../../src/infra/db/ubicaciones-pg-ingenuo.js';
import { crearUbicacionesMemoria } from '../../src/infra/memoria/ubicaciones-memoria.js';
import { AHORA, CENTRO, CHOFER_A, CHOFER_B, CHOFER_C, desplazar } from '../dominio/preparar.js';
import { baseLimpia, cerrarBase } from './base-pg.js';

const TTL_S = 15;
const CELDA_M = 1000;
const FLUSH_MS = 1000;
const TODO = { desde: new Date(0), hasta: new Date('2100-01-01T00:00:00.000Z') };

const antes = (segundos) => new Date(AHORA.getTime() - segundos * 1000);
const despues = (segundos) => new Date(AHORA.getTime() + segundos * 1000);
const ids = (candidatos) => candidatos.map((candidato) => candidato.choferId);

const adaptadores = [
  ['memoria', async () => crearUbicacionesMemoria({ celdaM: CELDA_M, ttlS: TTL_S })],
  ['pg ingenuo', async () => crearUbicacionesPgIngenuo({ pool: await baseLimpia(), ttlS: TTL_S })],
  ['grilla en lotes', async () => crearUbicacionesGrillaLotes({
    pool: await baseLimpia(),
    logger: crearLogger({ nivel: 'error', escribir: () => {} }),
    celdaM: CELDA_M,
    ttlS: TTL_S,
    flushMs: FLUSH_MS,
  })],
];

after(cerrarBase);

for (const [nombre, crear] of adaptadores) {
  describe(`Ubicaciones (${nombre})`, () => {
    let ubicaciones;

    beforeEach(async () => {
      ubicaciones = await crear();
    });

    async function registrar(choferId, punto, registradoEn = AHORA, enHistorial = false) {
      await ubicaciones.registrar({ choferId, ...punto, registradoEn, enHistorial });
    }

    test('sin datos no hay posición, candidatos ni recorrido', async () => {
      assert.equal(await ubicaciones.posicion({ choferId: CHOFER_A, ahora: AHORA }), null);
      assert.deepEqual(await ubicaciones.cercanos({ ...CENTRO, radioM: 5000, limite: 10, ahora: AHORA }), []);
      assert.deepEqual(await ubicaciones.recorrido({ choferId: CHOFER_A, ...TODO }), []);
      assert.equal(await ubicaciones.purgar({ antesDe: despues(1) }), 0);
    });

    test('registrar fija la última posición y un nuevo registro la reemplaza', async () => {
      const nueva = desplazar(CENTRO, { esteM: 3000 });

      await registrar(CHOFER_A, CENTRO, AHORA);
      assert.deepEqual(await ubicaciones.posicion({ choferId: CHOFER_A, ahora: AHORA }), { ...CENTRO, registradoEn: AHORA });

      await registrar(CHOFER_A, nueva, despues(2));
      assert.deepEqual(await ubicaciones.posicion({ choferId: CHOFER_A, ahora: despues(2) }), { ...nueva, registradoEn: despues(2) });
      const candidatos = await ubicaciones.cercanos({ ...CENTRO, radioM: 10_000, limite: 10, ahora: despues(2) });
      assert.deepEqual(ids(candidatos), [CHOFER_A]);
    });

    test('un registro más viejo no pisa a uno más nuevo del mismo chofer', async () => {
      const vieja = desplazar(CENTRO, { esteM: 3000 });

      await registrar(CHOFER_A, CENTRO, despues(2));
      await registrar(CHOFER_A, vieja, AHORA);

      assert.deepEqual(await ubicaciones.posicion({ choferId: CHOFER_A, ahora: despues(2) }), { ...CENTRO, registradoEn: despues(2) });
    });

    test('cercanos ordena por distancia y desempata por id, y respeta radio y límite', async () => {
      await registrar(CHOFER_C, desplazar(CENTRO, { esteM: 300 }));
      await registrar(CHOFER_B, desplazar(CENTRO, { norteM: 100 }));
      await registrar(CHOFER_A, desplazar(CENTRO, { norteM: -100 }));
      await registrar('00000000-0000-4000-8000-000000000099', desplazar(CENTRO, { esteM: 9000 }));

      const todos = await ubicaciones.cercanos({ ...CENTRO, radioM: 5000, limite: 10, ahora: AHORA });
      const conLimite = await ubicaciones.cercanos({ ...CENTRO, radioM: 5000, limite: 2, ahora: AHORA });
      const conRadio = await ubicaciones.cercanos({ ...CENTRO, radioM: 200, limite: 10, ahora: AHORA });

      assert.deepEqual(ids(todos), [CHOFER_A, CHOFER_B, CHOFER_C]);
      assert.ok(Math.abs(todos[0].distanciaM - 100) < 0.5);
      assert.deepEqual(ids(conLimite), [CHOFER_A, CHOFER_B]);
      assert.deepEqual(ids(conRadio), [CHOFER_A, CHOFER_B]);
    });

    test('las posiciones vencidas no aparecen y la que está justo en el TTL sí', async () => {
      await registrar(CHOFER_A, desplazar(CENTRO, { esteM: 100 }), antes(TTL_S));
      await registrar(CHOFER_B, desplazar(CENTRO, { esteM: 200 }), new Date(antes(TTL_S).getTime() - 1));

      const candidatos = await ubicaciones.cercanos({ ...CENTRO, radioM: 5000, limite: 10, ahora: AHORA });

      assert.deepEqual(ids(candidatos), [CHOFER_A]);
      assert.ok(await ubicaciones.posicion({ choferId: CHOFER_A, ahora: AHORA }));
      assert.equal(await ubicaciones.posicion({ choferId: CHOFER_B, ahora: AHORA }), null);
    });

    test('solo entran al historial los puntos marcados y el recorrido sale en orden cronológico', async () => {
      await registrar(CHOFER_A, desplazar(CENTRO, { norteM: 200 }), despues(10), true);
      await registrar(CHOFER_A, desplazar(CENTRO, { norteM: 100 }), despues(5), false);
      await registrar(CHOFER_A, CENTRO, AHORA, true);
      await registrar(CHOFER_B, CENTRO, despues(3), true);

      const puntos = await ubicaciones.recorrido({ choferId: CHOFER_A, ...TODO });

      assert.deepEqual(puntos.map((punto) => punto.registradoEn), [AHORA, despues(10)]);
      assert.deepEqual(puntos[0], { ...CENTRO, registradoEn: AHORA });
    });

    test('el recorrido incluye los dos extremos del intervalo', async () => {
      for (const segundos of [0, 5, 10, 15]) await registrar(CHOFER_A, CENTRO, despues(segundos), true);

      const puntos = await ubicaciones.recorrido({ choferId: CHOFER_A, desde: despues(5), hasta: despues(10) });

      assert.deepEqual(puntos.map((punto) => punto.registradoEn), [despues(5), despues(10)]);
    });

    test('purgar borra solo lo anterior al corte, devuelve cuántos y no toca la última posición', async () => {
      await registrar(CHOFER_A, CENTRO, antes(20), true);
      await registrar(CHOFER_A, CENTRO, antes(10), true);
      await registrar(CHOFER_B, CENTRO, AHORA, true);

      const eliminados = await ubicaciones.purgar({ antesDe: antes(10) });

      assert.equal(eliminados, 1);
      assert.deepEqual(
        (await ubicaciones.recorrido({ choferId: CHOFER_A, ...TODO })).map((punto) => punto.registradoEn),
        [antes(10)],
      );
      assert.equal((await ubicaciones.recorrido({ choferId: CHOFER_B, ...TODO })).length, 1);
      assert.ok(await ubicaciones.posicion({ choferId: CHOFER_A, ahora: antes(10) }));
    });
  });
}
