import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CENTRO, prepararDominio, ZONA } from './preparar.js';

test('devuelve solo las zonas activas y sin el campo activa', async () => {
  const inactiva = { id: 'zona-vieja', nombre: 'Vieja', centro: CENTRO, radioM: 1000, activa: false };
  const dominio = prepararDominio({ zonas: [ZONA, inactiva] });

  const zonas = await dominio.listarZonasActivas();

  assert.deepEqual(zonas, [{ id: ZONA.id, nombre: ZONA.nombre, centro: ZONA.centro, radioM: ZONA.radioM }]);
});

test('sin zonas activas devuelve una lista vacía', async () => {
  const dominio = prepararDominio({ zonas: [{ ...ZONA, activa: false }] });

  assert.deepEqual(await dominio.listarZonasActivas(), []);
});
