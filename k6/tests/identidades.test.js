import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { emailDeUsuario, idDeUsuario, patronDeIdsDeCarga } from '../lib/identidades.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('identidades de la carga', () => {
  it('los ids son uuid v4 válidos, distintos por número y por tipo, y no pisan los del seed ni los del simulador', () => {
    const ids = new Set();
    for (const tipo of ['pasajero', 'chofer', 'carrera']) {
      for (const numero of [1, 2, 500]) {
        const id = idDeUsuario(tipo, numero);
        assert.match(id, UUID);
        ids.add(id);
      }
    }
    assert.equal(ids.size, 9);
    assert.ok(![...ids].some((id) => id.includes('-8000-') || id.includes('-a000-') || id.includes('-b000-')));
  });

  it('el email sale en minúscula, con el número relleno y siempre es distinto', () => {
    assert.equal(emailDeUsuario('pasajero', 7), 'carga-pasajero-0007@rumbo.test');
    assert.equal(emailDeUsuario('carrera', 10), 'carga-carrera-0010@rumbo.test');
  });

  it('el patrón de limpieza coincide con los pasajeros de la carga y con ningún otro tipo', () => {
    const prefijo = patronDeIdsDeCarga('pasajero').replace('%', '');
    assert.ok(idDeUsuario('pasajero', 3).startsWith(prefijo));
    assert.ok(!idDeUsuario('chofer', 3).startsWith(prefijo));
  });
});
