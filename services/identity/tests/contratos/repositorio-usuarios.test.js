import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, describe, test } from 'node:test';
import { prepararBaseDeTest } from '@rumbo/shared/db.js';
import { carpetaMigraciones } from '../../src/composicion.js';
import { crearRepositorioUsuariosPg } from '../../src/infra/db/repositorio-usuarios-pg.js';
import { crearRepositorioUsuariosMemoria } from '../../src/infra/memoria/repositorio-usuarios-memoria.js';

function usuario(cambios = {}) {
  return {
    id: randomUUID(),
    email: 'ana@mail.com',
    nombre: 'Ana',
    rol: 'pasajero',
    passwordHash: '$argon2id$v=19$m=19456,t=2,p=1$hash-de-prueba',
    activo: true,
    creadoEn: new Date('2026-10-01T12:00:00.123Z'),
    ...cambios,
  };
}

function contratoDelRepositorio(nombre, adaptador) {
  describe(`RepositorioUsuarios (${nombre})`, () => {
    let usuarios;
    beforeEach(async () => {
      usuarios = await adaptador.preparar();
    });
    after(() => adaptador.cerrar());

    test('guarda un usuario y lo encuentra por email y por id con los mismos datos', async () => {
      const ana = usuario();

      await usuarios.crear(ana);

      assert.deepEqual(await usuarios.buscarPorEmail('ana@mail.com'), ana);
      assert.deepEqual(await usuarios.buscarPorId(ana.id), ana);
    });

    test('devuelve null si no existe', async () => {
      assert.equal(await usuarios.buscarPorEmail('nadie@mail.com'), null);
      assert.equal(await usuarios.buscarPorId(randomUUID()), null);
    });

    test('un email repetido lanza EMAIL_YA_REGISTRADO', async () => {
      await usuarios.crear(usuario());

      await assert.rejects(usuarios.crear(usuario()), { codigo: 'EMAIL_YA_REGISTRADO' });
    });

    test('dos registros simultáneos con el mismo email: queda uno solo', async () => {
      const resultados = await Promise.allSettled([usuarios.crear(usuario()), usuarios.crear(usuario())]);

      assert.deepEqual(resultados.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
      assert.equal(resultados.find((r) => r.status === 'rejected').reason.codigo, 'EMAIL_YA_REGISTRADO');
      assert.ok(await usuarios.buscarPorEmail('ana@mail.com'));
    });
  });
}

contratoDelRepositorio('memoria', {
  preparar: async () => crearRepositorioUsuariosMemoria(),
  cerrar: async () => {},
});

let pool;
contratoDelRepositorio('pg', {
  async preparar() {
    pool ??= await prepararBaseDeTest(process.env.IDENTITY_TEST_DATABASE_URL, carpetaMigraciones);
    await pool.query('TRUNCATE usuarios');
    return crearRepositorioUsuariosPg(pool);
  },
  async cerrar() {
    await pool?.end();
  },
});
