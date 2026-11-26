import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, describe, test } from 'node:test';
import { crearNotificadorPg } from '../../src/infra/externos/notificador-pg.js';
import { crearNotificadorMemoria } from '../../src/infra/memoria/notificador-memoria.js';
import { crearRelojManual } from '../../src/infra/memoria/reloj-manual.js';
import { baseLimpia, cerrarBase } from './base-pg.js';
import { AHORA } from './datos.js';

const logger = { info() {}, warn() {}, error() {} };
const aviso = (usuarioId, mensaje) => ({ usuarioId, viajeId: null, tipo: 'viaje_asignado', mensaje });

function contratoDelNotificador(nombre, adaptador) {
  describe(`Notificador (${nombre})`, () => {
    let notificador;
    beforeEach(async () => {
      notificador = await adaptador.preparar();
    });
    after(() => adaptador.cerrar());

    test('lista los avisos del usuario con los campos documentados, sin leer y sin los de otros', async () => {
      const usuarioId = randomUUID();
      await notificador.notificar(aviso(usuarioId, 'Un chofer aceptó tu viaje'));
      await notificador.notificar(aviso(randomUUID(), 'De otro usuario'));

      const propios = await notificador.listarDelUsuario({ usuarioId, limite: 10 });

      assert.equal(propios.length, 1);
      assert.deepEqual(Object.keys(propios[0]).sort(), ['creadoEn', 'id', 'leida', 'mensaje', 'tipo', 'viajeId']);
      assert.deepEqual(
        [propios[0].tipo, propios[0].mensaje, propios[0].viajeId, propios[0].leida],
        ['viaje_asignado', 'Un chofer aceptó tu viaje', null, false],
      );
      assert.ok(propios[0].creadoEn instanceof Date);
    });

    test('lista del más nuevo al más viejo y respeta el límite', async () => {
      const usuarioId = randomUUID();
      for (const mensaje of ['uno', 'dos', 'tres']) {
        await notificador.notificar(aviso(usuarioId, mensaje));
        await adaptador.avanzar();
      }

      const todos = await notificador.listarDelUsuario({ usuarioId, limite: 10 });
      const dos = await notificador.listarDelUsuario({ usuarioId, limite: 2 });

      assert.deepEqual(todos.map((n) => n.mensaje), ['tres', 'dos', 'uno']);
      assert.deepEqual(dos.map((n) => n.mensaje), ['tres', 'dos']);
    });

    test('un usuario sin avisos recibe una lista vacía', async () => {
      assert.deepEqual(await notificador.listarDelUsuario({ usuarioId: randomUUID(), limite: 10 }), []);
    });
  });
}

contratoDelNotificador('memoria', {
  async preparar() {
    this.reloj = crearRelojManual(AHORA);
    return crearNotificadorMemoria({ reloj: this.reloj });
  },
  async avanzar() {
    this.reloj.avanzar(1000);
  },
  async cerrar() {},
});

contratoDelNotificador('pg', {
  async preparar() {
    return crearNotificadorPg({ pool: await baseLimpia(), logger });
  },
  async avanzar() {
    await new Promise((resolve) => setTimeout(resolve, 5));
  },
  cerrar: cerrarBase,
});
