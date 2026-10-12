import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chofer, validarPerfil } from '../../src/dominio/chofer.js';

function chofer(cambios = {}) {
  return new Chofer({ usuarioId: 'c1', nombre: 'Ana', patente: 'AB123CD', modelo: 'Etios', habilitado: true, disponible: false, ...cambios });
}

test('un chofer habilitado puede declararse disponible y no disponible', () => {
  const ana = chofer();

  ana.declararDisponibilidad(true);
  assert.equal(ana.disponible, true);
  ana.declararDisponibilidad(false);
  assert.equal(ana.disponible, false);
});

test('un chofer sin habilitación no puede declararse disponible', () => {
  const ana = chofer({ habilitado: false });

  assert.throws(() => ana.declararDisponibilidad(true), { codigo: 'CHOFER_NO_HABILITADO' });
  assert.equal(ana.disponible, false);
});

test('un chofer sin habilitación sí puede declararse no disponible', () => {
  const ana = chofer({ habilitado: false, disponible: true });

  ana.declararDisponibilidad(false);

  assert.equal(ana.disponible, false);
});

test('el perfil exige nombre, patente y modelo con contenido', () => {
  assert.doesNotThrow(() => validarPerfil({ nombre: 'Ana', patente: 'AB123CD', modelo: 'Etios' }));
  for (const campo of ['nombre', 'patente', 'modelo']) {
    for (const valor of ['', '   ', undefined, 5]) {
      const perfil = { nombre: 'Ana', patente: 'AB123CD', modelo: 'Etios', [campo]: valor };
      assert.throws(() => validarPerfil(perfil), { codigo: 'VALIDACION_FALLIDA' }, `${campo}=${String(valor)}`);
    }
  }
});
