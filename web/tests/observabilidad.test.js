import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { comandoDeLog, ERRORES_CONTROLADOS, PASOS } from '../js/errores-controlados.js';
import { clasificar, describirCambio } from '../js/salud.js';

describe('errores controlados', () => {
  it('cada error tiene un id propio y un recorrido hecho solo de pasos conocidos', () => {
    const ids = ERRORES_CONTROLADOS.map((error) => error.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const error of ERRORES_CONTROLADOS) {
      for (const paso of error.recorrido.activos) assert.ok(PASOS.includes(paso), `${error.id}: paso desconocido ${paso}`);
      assert.ok(error.recorrido.activos.includes(error.recorrido.cortadoEn), `${error.id}: el corte no esta entre los pasos activos`);
      assert.ok(['identity', 'trips', 'location'].includes(error.servicio));
    }
  });

  it('el comando de log busca el idCorrelacion en el servicio que respondio', () => {
    assert.equal(comandoDeLog('trips', 'abc-123'), 'docker compose logs trips | findstr abc-123');
  });
});

describe('estado de los servicios', () => {
  it('vivo y listo es sano, vivo sin base es degradado, sin respuesta es caido', () => {
    assert.equal(clasificar({ vivo: true, listo: true }), 'sano');
    assert.equal(clasificar({ vivo: true, listo: false }), 'degradado');
    assert.equal(clasificar({ vivo: false, listo: false }), 'caido');
  });

  it('describe la caida y la vuelta con la hora', () => {
    const instante = new Date(2026, 9, 29, 14, 2, 11);
    assert.equal(describirCambio({ nombre: 'location', anterior: 'sano', actual: 'caido', instante }), 'location caído 14:02:11');
    assert.equal(describirCambio({ nombre: 'location', anterior: 'caido', actual: 'sano', instante }), 'location de vuelta 14:02:11');
  });
});
