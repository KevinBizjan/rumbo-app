import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { desplazar } from '../src/lib/geo.js';
import { comandoDeLog, ERRORES_CONTROLADOS, PASOS } from '../src/lib/errores-controlados.js';
import { armarGrupos, METRICAS_CARRERA, METRICAS_TAREA_PESADA, valorEn } from '../src/lib/mediciones.js';
import { clasificar, describirCambio } from '../src/lib/salud.js';

describe('salud de los servicios', () => {
  it('un servicio que no responde está caído aunque otra cosa diga lo contrario', () => {
    assert.equal(clasificar({ vivo: false, listo: true }), 'caido');
  });

  it('vivo pero sin base lista está degradado y vivo y listo está sano', () => {
    assert.equal(clasificar({ vivo: true, listo: false }), 'degradado');
    assert.equal(clasificar({ vivo: true, listo: true }), 'sano');
  });

  it('describe la caída y la recuperación con el nombre del servicio', () => {
    const instante = new Date('2026-10-30T12:00:00Z');
    assert.match(describirCambio({ nombre: 'location', anterior: 'sano', actual: 'caido', instante }), /location caído/);
    assert.match(describirCambio({ nombre: 'location', anterior: 'caido', actual: 'sano', instante }), /location volvió/);
  });
});

describe('errores controlados', () => {
  it('cada recorrido corta en un paso que figura entre los activos y todos son pasos conocidos', () => {
    for (const error of ERRORES_CONTROLADOS) {
      assert.ok(error.recorrido.activos.includes(error.recorrido.cortadoEn), error.id);
      for (const paso of error.recorrido.activos) assert.ok(PASOS.includes(paso), `${error.id}: ${paso}`);
    }
  });

  it('los identificadores no se repiten', () => {
    assert.equal(new Set(ERRORES_CONTROLADOS.map((error) => error.id)).size, ERRORES_CONTROLADOS.length);
  });

  it('el comando de log busca el id de correlación en el servicio indicado', () => {
    assert.equal(comandoDeLog('trips', 'abc-123'), 'docker compose logs trips | findstr abc-123');
  });

  it('en producción el comando apunta al compose de despliegue/', () => {
    assert.equal(
      comandoDeLog('trips', 'abc-123', { produccion: true }),
      'docker compose -f despliegue/docker-compose.yml logs trips | findstr abc-123',
    );
  });

  it('hay un error controlado de 403 que un pasajero o un chofer puede provocar contra una ruta del operador', () => {
    const rol = ERRORES_CONTROLADOS.find((error) => error.id === 'rol');
    assert.match(rol.etiqueta, /403/);
    assert.equal(rol.requiereSesion, true);
    assert.equal(rol.servicio, 'trips');
  });
});

describe('mediciones', () => {
  it('valorEn recorre una ruta con puntos y devuelve undefined si no existe', () => {
    assert.equal(valorEn({ a: { b: { c: 7 } } }, 'a.b.c'), 7);
    assert.equal(valorEn({ a: 1 }, 'a.b.c'), undefined);
  });

  it('armarGrupos arma un grupo por escenario con un valor por corrida', () => {
    const conjuntos = [{ etiqueta: 'Base', clase: 'x', corridas: [{ p: { v: 1 } }, { p: { v: 2 } }, { p: { v: 3 } }] }];
    assert.deepEqual(armarGrupos(conjuntos, 'p.v'), [{ etiqueta: 'Base', clase: 'x', valores: [1, 2, 3] }]);
  });

  it('las métricas declaran título, ruta e hipótesis', () => {
    for (const metrica of [...METRICAS_TAREA_PESADA, ...METRICAS_CARRERA]) {
      assert.ok(metrica.titulo && metrica.ruta && metrica.hipotesis);
    }
  });
});

describe('desplazar', () => {
  it('mover 1000 m al norte sube unos 0,009 grados de latitud', () => {
    const punto = desplazar({ lat: -27.45, lng: -58.98 }, { nortM: 1000, esteM: 0 });
    assert.ok(Math.abs(punto.lat - (-27.45) - 0.00898) < 0.0001);
    assert.equal(punto.lng, -58.98);
  });
});
