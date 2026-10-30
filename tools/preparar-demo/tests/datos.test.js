import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comprobarDatos } from '../src/datos.js';

const CANTIDADES = { usuarios: 9, choferes: 5, parametros_tarifa: 1, zonas: 1 };

function contarCon(cantidades) {
  return async (base, consulta) => cantidades[/FROM (\w+)/.exec(consulta)[1]];
}

test('con los datos del seed la comprobación pasa', async () => {
  const resultado = await comprobarDatos({ contar: contarCon(CANTIDADES) });

  assert.equal(resultado.estado, 'ok');
});

test('una base sin cargar (usuarios en 0) falla y dice cuántos hay y cuántos se esperaban', async () => {
  const resultado = await comprobarDatos({ contar: contarCon({ ...CANTIDADES, usuarios: 0 }) });

  assert.equal(resultado.estado, 'falla');
  assert.deepEqual(resultado.detalle, ['identity.usuarios: hay 0 y se esperaban al menos 9']);
});

test('más datos de los mínimos no es un problema', async () => {
  const resultado = await comprobarDatos({ contar: contarCon({ ...CANTIDADES, choferes: 505 }) });

  assert.equal(resultado.estado, 'ok');
});

test('si la base no responde, cada consulta se informa como falla sin cortar la comprobación', async () => {
  const contar = async () => {
    throw new Error('connect ECONNREFUSED');
  };

  const resultado = await comprobarDatos({ contar });

  assert.equal(resultado.estado, 'falla');
  assert.equal(resultado.detalle.length, 4);
  assert.match(resultado.detalle[0], /no se pudo consultar \(connect ECONNREFUSED\)/);
});

test('las consultas son fijas: solo cuentan filas de una tabla', async () => {
  const consultas = [];

  await comprobarDatos({
    contar: async (base, consulta) => {
      consultas.push(consulta);
      return 99;
    },
  });

  assert.equal(consultas.length, 4);
  assert.ok(consultas.every((consulta) => /^SELECT count\(\*\)::int AS cantidad FROM [a-z_]+$/.test(consulta)));
});
