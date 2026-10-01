import assert from 'node:assert/strict';
import path from 'node:path';
import { after, beforeEach, describe, test } from 'node:test';
import { crearStoreIdempotenciaMemoria } from '../src/idempotencia-memoria.js';
import { crearStoreIdempotenciaPg } from '../src/idempotencia-pg.js';
import { baseDeTestLimpia } from './ayudas.js';

const MIGRACIONES = path.join(import.meta.dirname, 'fixtures', 'migraciones-idempotencia');
const ANA = '3f0c8a52-6c2e-4b8a-9d61-2f1d5c7e9a10';
const BETO = '9b2d7c1e-4f3a-4e6b-8a5d-1c2b3a4d5e6f';

function contratoDelStore(nombre, adaptador) {
  describe(`StoreIdempotencia (${nombre})`, () => {
    let store;
    beforeEach(async () => {
      store = await adaptador.preparar();
    });
    after(() => adaptador.cerrar());

    test('reserva una clave nueva y la segunda vez devuelve el registro en proceso', async () => {
      assert.deepEqual(await store.reservar(ANA, 'clave-1', 'huella-a'), { reservada: true });
      assert.deepEqual(await store.reservar(ANA, 'clave-1', 'huella-b'), {
        reservada: false,
        registro: { huella: 'huella-a', estado: 'en_proceso', codigoHttp: null, cuerpo: null },
      });
    });

    test('completar guarda el código y el cuerpo tal cual', async () => {
      const cuerpo = { id: 7, items: [{ precioCent: 312000 }], nota: null };
      await store.reservar(ANA, 'clave-1', 'huella-a');

      await store.completar(ANA, 'clave-1', { codigoHttp: 201, cuerpo });

      const { registro } = await store.reservar(ANA, 'clave-1', 'huella-a');
      assert.deepEqual(registro, { huella: 'huella-a', estado: 'completada', codigoHttp: 201, cuerpo });
    });

    test('liberar permite reservar de nuevo, pero no borra una completada', async () => {
      await store.reservar(ANA, 'en-proceso', 'h');
      await store.reservar(ANA, 'terminada', 'h');
      await store.completar(ANA, 'terminada', { codigoHttp: 200, cuerpo: {} });

      await store.liberar(ANA, 'en-proceso');
      await store.liberar(ANA, 'terminada');

      assert.equal((await store.reservar(ANA, 'en-proceso', 'h')).reservada, true);
      assert.equal((await store.reservar(ANA, 'terminada', 'h')).registro.estado, 'completada');
    });

    test('la misma clave de dos usuarios distintos no choca', async () => {
      assert.equal((await store.reservar(ANA, 'clave', 'h')).reservada, true);
      assert.equal((await store.reservar(BETO, 'clave', 'h')).reservada, true);
    });

    test('diez reservas simultáneas de la misma clave: exactamente una gana', async () => {
      const resultados = await Promise.all(Array.from({ length: 10 }, () => store.reservar(ANA, 'clave', 'h')));

      assert.equal(resultados.filter((resultado) => resultado.reservada).length, 1);
    });

    test('purgarVencidas borra solo las claves de más de 24 h', async () => {
      await store.reservar(ANA, 'vieja', 'h');
      await adaptador.pasarHoras(25);
      await store.reservar(ANA, 'nueva', 'h');

      assert.equal(await store.purgarVencidas(), 1);
      assert.equal((await store.reservar(ANA, 'vieja', 'h')).reservada, true);
      assert.equal((await store.reservar(ANA, 'nueva', 'h')).reservada, false);
    });
  });
}

let horasPasadas = 0;
contratoDelStore('memoria', {
  async preparar() {
    horasPasadas = 0;
    return crearStoreIdempotenciaMemoria({ ahora: () => new Date(Date.now() + horasPasadas * 3_600_000) });
  },
  async pasarHoras(horas) {
    horasPasadas += horas;
  },
  async cerrar() {},
});

let pool;
contratoDelStore('pg', {
  async preparar() {
    pool ??= await baseDeTestLimpia(MIGRACIONES);
    await pool.query('TRUNCATE idempotencia');
    return crearStoreIdempotenciaPg(pool);
  },
  async pasarHoras(horas) {
    await pool.query('UPDATE idempotencia SET creado_en = creado_en - make_interval(hours => $1)', [horas]);
  },
  async cerrar() {
    await pool?.end();
  },
});
