import assert from 'node:assert/strict';
import { test } from 'node:test';
import { esquemaEntorno, leerArgumentos } from '../src/config.js';

const ENTORNO = {
  IDENTITY_PORT: '3001',
  TRIPS_PORT: '3002',
  LOCATION_PORT: '3003',
  IDENTITY_DATABASE_URL: 'postgres://rumbo:rumbo@localhost:5432/identity_db',
  TRIPS_DATABASE_URL: 'postgres://rumbo:rumbo@localhost:5432/trips_db',
};

test('sin argumentos borra y pide confirmación', () => {
  assert.deepEqual(leerArgumentos([]), { sinBorrar: false, soloComprobar: false, confirmado: false });
});

test('acepta las tres opciones y solo esas', () => {
  assert.deepEqual(leerArgumentos(['--sin-borrar', '--si']), { sinBorrar: true, soloComprobar: false, confirmado: true });
  assert.equal(leerArgumentos(['--solo-comprobar']).soloComprobar, true);
  assert.throws(() => leerArgumentos(['--borrar-todo']), /Unknown option/);
});

test('el entorno arma los puertos y las bases que se comprueban', () => {
  const entorno = esquemaEntorno.parse(ENTORNO);

  assert.deepEqual(entorno.puertos, { identity: 3001, trips: 3002, location: 3003 });
  assert.equal(entorno.urlsDeBase.trips, ENTORNO.TRIPS_DATABASE_URL);
});

test('una variable faltante o inválida rechaza el entorno', () => {
  const sinPuerto = { ...ENTORNO };
  delete sinPuerto.TRIPS_PORT;

  assert.equal(esquemaEntorno.safeParse(sinPuerto).success, false);
  assert.equal(esquemaEntorno.safeParse({ ...ENTORNO, TRIPS_DATABASE_URL: 'no-es-una-url' }).success, false);
});
