import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CHOFERES_EN_CARRERA } from '../../tools/produccion-local/src/entorno.js';
import { CHOFERES_CARRERA, leerConfig, urlsDeBase, USUARIOS_PREPARADOS } from '../config.js';

describe('leerConfig', () => {
  it('sin variables usa el destino desarrollo y el perfil demo, directo a los puertos de la raíz', () => {
    const config = leerConfig({});
    assert.equal(config.destino, 'desarrollo');
    assert.equal(config.perfil, 'demo');
    assert.deepEqual(config.urls, {
      identity: 'http://localhost:3001',
      trips: 'http://localhost:3002',
      location: 'http://localhost:3003',
    });
  });

  it('el destino produccion pasa por el proxy con los prefijos /api/identity, /api/trips y /api/location', () => {
    const { urls } = leerConfig({ DESTINO: 'produccion' });
    assert.deepEqual(urls, {
      identity: 'http://localhost:8088/api/identity',
      trips: 'http://localhost:8088/api/trips',
      location: 'http://localhost:8088/api/location',
    });
  });

  it('las URLs se pueden cambiar por variables de entorno, con o sin barra final', () => {
    assert.equal(leerConfig({ DESTINO: 'produccion', URL_PRODUCCION: 'http://otra-maquina:9000/' }).urls.trips, 'http://otra-maquina:9000/api/trips');
    assert.equal(leerConfig({ URL_TRIPS: 'http://trips:4000' }).urls.trips, 'http://trips:4000');
  });

  it('rechaza un DESTINO o un PERFIL desconocido nombrando la variable', () => {
    assert.throws(() => leerConfig({ DESTINO: 'staging' }), /DESTINO/);
    assert.throws(() => leerConfig({ PERFIL: 'maraton' }), /PERFIL/);
  });

  it('el perfil estres duplica la tasa en cada escalón, de 25 a 3200 pedidos por segundo, de 30 a 60 segundos cada uno, con ramping-arrival-rate', () => {
    const { tasa } = leerConfig({ PERFIL: 'estres' });
    assert.equal(tasa.ejecutor, 'ramping-arrival-rate');
    assert.deepEqual(tasa.escalones.map((escalon) => escalon.tasa), [25, 50, 100, 200, 400, 800, 1600, 3200]);
    for (const { duracionS } of tasa.escalones) assert.ok(duracionS >= 30 && duracionS <= 60);
  });

  it('demo y carga tienen un solo escalón con tasa constante', () => {
    for (const perfil of ['demo', 'carga']) {
      const { tasa } = leerConfig({ PERFIL: perfil });
      assert.equal(tasa.ejecutor, 'constant-arrival-rate');
      assert.equal(tasa.escalones.length, 1);
    }
  });

  it('cada perfil alcanza con los usuarios que prepara preparar.js: cada uno queda por debajo de 1 pedido por segundo', () => {
    for (const perfil of ['demo', 'carga', 'estres']) {
      const { tasa } = leerConfig({ PERFIL: perfil });
      const mayor = Math.max(...tasa.escalones.map((escalon) => escalon.tasa));
      assert.ok(tasa.usuarios >= mayor, `${perfil}: ${tasa.usuarios} usuarios para ${mayor} pedidos por segundo`);
      assert.ok(tasa.usuarios <= USUARIOS_PREPARADOS, `${perfil} pide más usuarios de los que prepara preparar.js`);
    }
  });

  it('el escenario de aceptaciones no escala con estres: usa las carreras del perfil carga', () => {
    assert.equal(leerConfig({ PERFIL: 'estres' }).carrera.carreras, leerConfig({ PERFIL: 'carga' }).carrera.carreras);
  });

  it('los choferes de la carrera son los mismos que iguala OLEADA_TAMANO en produccion:carga', () => {
    assert.equal(CHOFERES_CARRERA, CHOFERES_EN_CARRERA);
  });
});

describe('urlsDeBase', () => {
  it('en desarrollo usa las variables de la raíz o los valores de .env.example', () => {
    assert.equal(urlsDeBase('desarrollo', {}).trips, 'postgres://rumbo:rumbo@localhost:5432/trips_db');
    assert.equal(urlsDeBase('desarrollo', { IDENTITY_DATABASE_URL: 'postgres://x:y@h:1/identity_db' }).identity, 'postgres://x:y@h:1/identity_db');
  });

  it('en produccion se conecta al Postgres que publica docker-compose.carga.yml, solo en 127.0.0.1:5433', () => {
    const urls = urlsDeBase('produccion', { POSTGRES_USER: 'rumbo', POSTGRES_PASSWORD: 'abc123' });
    assert.equal(urls.identity, 'postgres://rumbo:abc123@127.0.0.1:5433/identity_db');
    assert.equal(urls.trips, 'postgres://rumbo:abc123@127.0.0.1:5433/trips_db');
  });

  it('en produccion codifica los caracteres especiales de la clave y exige las variables por nombre', () => {
    assert.equal(urlsDeBase('produccion', { POSTGRES_USER: 'rumbo', POSTGRES_PASSWORD: 'a@b/c' }).trips, 'postgres://rumbo:a%40b%2Fc@127.0.0.1:5433/trips_db');
    assert.throws(() => urlsDeBase('produccion', { POSTGRES_USER: 'rumbo' }), /POSTGRES_PASSWORD/);
  });
});
