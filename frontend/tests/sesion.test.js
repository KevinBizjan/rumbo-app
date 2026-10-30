import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { cerrarSesion, guardarSesion, leerSesion, RUTA_DE_ROL } from '../src/lib/sesion.js';

function simularAlmacenamiento() {
  const datos = new Map();
  globalThis.sessionStorage = {
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => datos.set(clave, String(valor)),
    removeItem: (clave) => datos.delete(clave),
  };
}

const usuario = { id: 'u1', nombre: 'Ana', rol: 'pasajero' };
const enUnaHora = () => new Date(Date.now() + 3_600_000).toISOString();

describe('sesion', () => {
  beforeEach(simularAlmacenamiento);

  it('sin nada guardado no hay sesión', () => {
    assert.equal(leerSesion(), null);
  });

  it('guarda y lee la sesión vigente', () => {
    guardarSesion({ token: 't', expiraEn: enUnaHora(), usuario });
    assert.equal(leerSesion().usuario.nombre, 'Ana');
  });

  it('una sesión vencida se borra y no se devuelve', () => {
    guardarSesion({ token: 't', expiraEn: new Date(Date.now() - 1000).toISOString(), usuario });
    assert.equal(leerSesion(), null);
    assert.equal(globalThis.sessionStorage.getItem('rumbo.sesion'), null);
  });

  it('cerrar la sesión la borra', () => {
    guardarSesion({ token: 't', expiraEn: enUnaHora(), usuario });
    cerrarSesion();
    assert.equal(leerSesion(), null);
  });

  it('cada rol tiene su pantalla', () => {
    assert.deepEqual(Object.keys(RUTA_DE_ROL).sort(), ['administrador', 'chofer', 'operador', 'pasajero']);
  });
});
