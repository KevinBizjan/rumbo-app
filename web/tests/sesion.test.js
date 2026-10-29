import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { cerrarSesion, guardarSesion, leerSesion } from '../js/sesion.js';

function almacenFalso() {
  const datos = new Map();
  return {
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => datos.set(clave, valor),
    removeItem: (clave) => datos.delete(clave),
  };
}

const usuario = { id: 'u1', nombre: 'Ana', rol: 'pasajero' };

describe('sesion', () => {
  beforeEach(() => {
    globalThis.sessionStorage = almacenFalso();
  });

  it('guarda y lee la sesion vigente', () => {
    const expiraEn = new Date(Date.now() + 60_000).toISOString();
    guardarSesion({ token: 't', expiraEn, usuario });
    assert.equal(leerSesion().token, 't');
  });

  it('una sesion vencida se descarta', () => {
    guardarSesion({ token: 't', expiraEn: new Date(Date.now() - 1000).toISOString(), usuario });
    assert.equal(leerSesion(), null);
    assert.equal(globalThis.sessionStorage.getItem('rumbo.sesion'), null);
  });

  it('cerrar la sesion la borra', () => {
    guardarSesion({ token: 't', expiraEn: new Date(Date.now() + 60_000).toISOString(), usuario });
    cerrarSesion();
    assert.equal(leerSesion(), null);
  });
});
