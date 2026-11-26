import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, describe, test } from 'node:test';
import { crearRepositorioChoferesPg } from '../../src/infra/db/repositorio-choferes-pg.js';
import { crearRepositorioChoferesMemoria } from '../../src/infra/memoria/repositorio-choferes-memoria.js';
import { crearTablasMemoria } from '../../src/infra/memoria/tablas-memoria.js';
import { baseLimpia, cerrarBase } from './base-pg.js';
import { AHORA } from './datos.js';

function perfil(usuarioId, cambios = {}) {
  return { usuarioId, nombre: 'Ana', patente: 'AB123CD', modelo: 'Etios', ahora: AHORA, ...cambios };
}

function contratoDelRepositorioDeChoferes(nombre, adaptador) {
  describe(`RepositorioChoferes (${nombre})`, () => {
    let choferes;
    beforeEach(async () => {
      choferes = await adaptador.preparar();
    });
    after(() => adaptador.cerrar());

    test('el primer perfil crea al chofer sin habilitar y sin disponibilidad', async () => {
      const id = randomUUID();

      const chofer = await choferes.guardarPerfil(perfil(id));

      assert.equal(chofer.usuarioId, id);
      assert.deepEqual([chofer.nombre, chofer.patente, chofer.modelo], ['Ana', 'AB123CD', 'Etios']);
      assert.deepEqual([chofer.habilitado, chofer.disponible], [false, false]);
      assert.equal(chofer.creadoEn.getTime(), AHORA.getTime());
      assert.deepEqual(await choferes.buscarPorId(id), chofer);
      assert.deepEqual(await choferes.bloquearPorId(id), chofer);
    });

    test('devuelve null si el chofer no existe', async () => {
      assert.equal(await choferes.buscarPorId(randomUUID()), null);
      assert.equal(await choferes.bloquearPorId(randomUUID()), null);
    });

    test('buscarDisponibles devuelve solo a los habilitados que se declararon disponibles entre los ids pedidos', async () => {
      const crear = async ({ habilitado, disponible }) => {
        const chofer = await choferes.guardarPerfil(perfil(randomUUID()));
        Object.assign(chofer, { habilitado, disponible });
        return choferes.guardar(chofer);
      };
      const libre = await crear({ habilitado: true, disponible: true });
      const sinHabilitar = await crear({ habilitado: false, disponible: true });
      const noDisponible = await crear({ habilitado: true, disponible: false });
      const ajeno = await crear({ habilitado: true, disponible: true });
      const pedidos = [libre.usuarioId, sinHabilitar.usuarioId, noDisponible.usuarioId, randomUUID()];

      assert.deepEqual(await choferes.buscarDisponibles(pedidos), [libre]);
      assert.deepEqual(await choferes.buscarDisponibles([]), []);
      assert.deepEqual(await choferes.buscarDisponibles([ajeno.usuarioId]), [ajeno]);
    });

    test('guardar escribe habilitado y disponible', async () => {
      const id = randomUUID();
      const chofer = await choferes.guardarPerfil(perfil(id));
      chofer.habilitado = true;
      chofer.disponible = true;

      const guardado = await choferes.guardar(chofer);

      assert.deepEqual([guardado.habilitado, guardado.disponible], [true, true]);
      assert.deepEqual(await choferes.buscarPorId(id), guardado);
    });

    test('guardar un chofer que no existe lanza NO_ENCONTRADO', async () => {
      const inexistente = await crearInexistente();

      await assert.rejects(choferes.guardar(inexistente), { codigo: 'NO_ENCONTRADO' });
    });

    test('guardar el perfil de nuevo cambia nombre, patente y modelo y conserva la habilitación', async () => {
      const id = randomUUID();
      const chofer = await choferes.guardarPerfil(perfil(id));
      chofer.habilitado = true;
      chofer.disponible = true;
      await choferes.guardar(chofer);

      const actualizado = await choferes.guardarPerfil(perfil(id, { nombre: 'Ana María', patente: 'ZZ999ZZ', ahora: new Date('2030-01-01') }));

      assert.deepEqual([actualizado.nombre, actualizado.patente], ['Ana María', 'ZZ999ZZ']);
      assert.deepEqual([actualizado.habilitado, actualizado.disponible], [true, true]);
      assert.equal(actualizado.creadoEn.getTime(), AHORA.getTime());
    });

    test('guardar el perfil y habilitar a la vez no se pisan entre sí', async () => {
      const id = randomUUID();
      const chofer = await choferes.guardarPerfil(perfil(id));
      chofer.habilitado = true;

      await Promise.all([choferes.guardarPerfil(perfil(id, { nombre: 'Nuevo nombre' })), choferes.guardar(chofer)]);

      const final = await choferes.buscarPorId(id);
      assert.equal(final.nombre, 'Nuevo nombre');
      assert.equal(final.habilitado, true);
    });

    test('dos primeros perfiles simultáneos del mismo chofer no fallan y dejan uno solo', async () => {
      const id = randomUUID();

      const resultados = await Promise.all([
        choferes.guardarPerfil(perfil(id, { nombre: 'Uno' })),
        choferes.guardarPerfil(perfil(id, { nombre: 'Dos' })),
      ]);

      assert.equal(resultados.length, 2);
      assert.ok(['Uno', 'Dos'].includes((await choferes.buscarPorId(id)).nombre));
    });

    test('listar devuelve a todos por nombre y filtra por habilitación', async () => {
      const [marta, ana, bruno] = [randomUUID(), randomUUID(), randomUUID()];
      for (const [id, nombre] of [[marta, 'Marta'], [ana, 'Ana'], [bruno, 'Bruno']]) await choferes.guardarPerfil(perfil(id, { nombre }));
      for (const id of [marta, bruno]) {
        const chofer = await choferes.buscarPorId(id);
        chofer.habilitado = true;
        await choferes.guardar(chofer);
      }

      const nombres = (lista) => lista.map((chofer) => chofer.nombre);

      assert.deepEqual(nombres(await choferes.listar({ habilitado: null })), ['Ana', 'Bruno', 'Marta']);
      assert.deepEqual(nombres(await choferes.listar({ habilitado: true })), ['Bruno', 'Marta']);
      assert.deepEqual(nombres(await choferes.listar({ habilitado: false })), ['Ana']);
    });

    test('listar sin choferes devuelve una lista vacía', async () => {
      assert.deepEqual(await choferes.listar({ habilitado: null }), []);
    });

    async function crearInexistente() {
      const existente = await choferes.guardarPerfil(perfil(randomUUID()));
      existente.usuarioId = randomUUID();
      return existente;
    }
  });
}

contratoDelRepositorioDeChoferes('memoria', {
  async preparar() {
    return crearRepositorioChoferesMemoria(crearTablasMemoria());
  },
  async cerrar() {},
});

contratoDelRepositorioDeChoferes('pg', {
  async preparar() {
    return crearRepositorioChoferesPg(await baseLimpia());
  },
  cerrar: cerrarBase,
});
