import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NoEncontrado } from '../../src/dominio/errores.js';
import { CHOFER, OTRO_CHOFER, prepararDominio, sembrarChofer } from './preparar.js';

test('devuelve el perfil del propio chofer con su habilitación y su disponibilidad', async () => {
  const dominio = prepararDominio();
  await sembrarChofer(dominio, { id: CHOFER.id });
  await dominio.cambiarDisponibilidad({ usuario: CHOFER, disponible: true });

  const chofer = await dominio.obtenerPerfilChofer({ usuario: CHOFER });

  assert.equal(chofer.usuarioId, CHOFER.id);
  assert.equal(chofer.habilitado, true);
  assert.equal(chofer.disponible, true);
});

test('un chofer que todavía no cargó su perfil recibe NO_ENCONTRADO', async () => {
  const dominio = prepararDominio();

  await assert.rejects(dominio.obtenerPerfilChofer({ usuario: CHOFER }), NoEncontrado);
});

test('cada chofer ve solo el suyo: el id sale del usuario, no de un parámetro', async () => {
  const dominio = prepararDominio();
  await sembrarChofer(dominio, { id: CHOFER.id });
  await dominio.guardarPerfilChofer({ usuario: OTRO_CHOFER, nombre: 'Otro', patente: 'ZZ999ZZ', modelo: 'Gol' });

  const propio = await dominio.obtenerPerfilChofer({ usuario: OTRO_CHOFER });

  assert.equal(propio.usuarioId, OTRO_CHOFER.id);
  assert.equal(propio.patente, 'ZZ999ZZ');
});
