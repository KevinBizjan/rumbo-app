import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { crearRepositorioParametrosPg } from '../../src/infra/db/repositorio-parametros-pg.js';
import { crearRepositorioZonasPg } from '../../src/infra/db/repositorio-zonas-pg.js';
import { crearCacheMemoria } from '../../src/infra/memoria/cache-memoria.js';
import { crearRelojManual } from '../../src/infra/memoria/reloj-manual.js';
import { crearCacheRedis } from '../../src/infra/redis/cache-redis.js';
import { crearRepositorioParametrosConCache } from '../../src/infra/redis/repositorio-parametros-cache.js';
import { crearRepositorioZonasConCache } from '../../src/infra/redis/repositorio-zonas-cache.js';
import { baseLimpia, cerrarBase } from '../contratos/base-pg.js';
import { CENTRO, CERCA, crearCliente, levantarTrips, TARIFA, tokenDe, USUARIOS, ZONA } from '../ayudas.js';

const PREFIJO = 'rumbo:test:integracion:';
const TTL_S = 60;

function contarLlamadas(repositorio) {
  const llamadas = [];
  const contado = Object.fromEntries(Object.entries(repositorio).map(([nombre, funcion]) => [nombre, (...argumentos) => {
    llamadas.push(nombre);
    return funcion(...argumentos);
  }]));
  return { contado, llamadas };
}

function crearEspias() {
  const eventos = [];
  const lineasDeLog = [];
  return {
    eventos,
    lineasDeLog,
    contadores: { acierto: (recurso) => eventos.push(`acierto ${recurso}`), fallo: (recurso) => eventos.push(`fallo ${recurso}`) },
    logger: { warn: (mensaje, campos) => lineasDeLog.push({ mensaje, ...campos }), info() {}, debug() {}, error() {} },
  };
}

describe('caché de la tarifa y las zonas sobre pg', () => {
  let redis;
  let espias;
  let base;

  beforeEach(async () => {
    base = await baseLimpia();
    espias = crearEspias();
    redis ??= crearCacheRedis({ url: process.env.REDIS_URL, prefijo: PREFIJO, logger: espias.logger });
    await redis.listo;
    await redis.borrar('tarifa', 'zonas', 'zonas-activas');
  });

  after(async () => {
    await redis.cerrar();
    await cerrarBase();
  });

  const opciones = () => ({ cache: redis, ttlS: TTL_S, contadores: espias.contadores, logger: espias.logger });

  test('la segunda lectura de la tarifa sale de la caché sin tocar la base', async () => {
    const { contado, llamadas } = contarLlamadas(crearRepositorioParametrosPg(base));
    const parametros = crearRepositorioParametrosConCache({ base: contado, ...opciones() });
    await parametros.guardar(TARIFA);

    const primera = await parametros.obtener();
    const segunda = await parametros.obtener();

    assert.deepEqual([primera, segunda], [TARIFA, TARIFA]);
    assert.deepEqual(llamadas, ['guardar', 'obtener']);
    assert.deepEqual(espias.eventos, ['fallo tarifa', 'acierto tarifa']);
  });

  test('guardar la tarifa invalida la caché y la lectura siguiente trae el valor nuevo', async () => {
    const { contado, llamadas } = contarLlamadas(crearRepositorioParametrosPg(base));
    const parametros = crearRepositorioParametrosConCache({ base: contado, ...opciones() });
    await parametros.guardar(TARIFA);
    await parametros.obtener();

    await parametros.guardar({ ...TARIFA, porKmCent: 123456 });

    assert.equal((await parametros.obtener()).porKmCent, 123456);
    assert.deepEqual(llamadas, ['guardar', 'obtener', 'guardar', 'obtener']);
  });

  test('las zonas se leen una vez por lista y guardar una zona invalida las dos', async () => {
    const { contado, llamadas } = contarLlamadas(crearRepositorioZonasPg(base));
    const zonas = crearRepositorioZonasConCache({ base: contado, ...opciones() });
    await zonas.guardar(ZONA);

    await zonas.listar();
    await zonas.listar();
    await zonas.listarActivas();
    await zonas.listarActivas();
    assert.deepEqual(llamadas, ['guardar', 'listar', 'listarActivas']);

    await zonas.guardar({ ...ZONA, activa: false });

    assert.deepEqual(await zonas.listarActivas(), []);
    assert.equal((await zonas.listar())[0].activa, false);
    assert.equal(espias.eventos.filter((evento) => evento.startsWith('fallo')).length, 4);
  });

  test('cuando la caché vence se vuelve a leer de la base', async () => {
    const reloj = crearRelojManual('2030-01-01T00:00:00Z');
    const { contado, llamadas } = contarLlamadas(crearRepositorioParametrosPg(base));
    const parametros = crearRepositorioParametrosConCache({ base: contado, ...opciones(), cache: crearCacheMemoria({ reloj }) });
    await parametros.guardar(TARIFA);
    await parametros.obtener();
    await parametros.obtener();

    reloj.avanzar((TTL_S + 1) * 1000);
    await parametros.obtener();

    assert.deepEqual(llamadas, ['guardar', 'obtener', 'obtener']);
  });

  test('si Redis no responde se lee de la base, se registra warn y no falla el pedido', async () => {
    const caida = crearCacheRedis({ url: 'redis://127.0.0.1:1', prefijo: PREFIJO, logger: espias.logger });
    const parametros = crearRepositorioParametrosConCache({ base: crearRepositorioParametrosPg(base), ...opciones(), cache: caida });
    await parametros.guardar(TARIFA);

    const leida = await parametros.obtener();
    await caida.cerrar();

    assert.deepEqual(leida, TARIFA);
    assert.ok(espias.lineasDeLog.some((linea) => linea.mensaje === 'La caché falló; se usa la base'));
  });
});

describe('estimaciones con la caché de Redis activa', () => {
  const admin = USUARIOS.admin;
  let trips;
  let cliente;
  let limpiador;

  async function estimar() {
    const respuesta = await cliente.pedir('POST', '/viajes/estimacion', { token: tokenDe(USUARIOS.pasajeroA), cuerpo: { origen: CENTRO, destino: CERCA } });
    assert.equal(respuesta.estado, 200);
    return respuesta.cuerpo.precioEstimadoCent;
  }

  beforeEach(async () => {
    limpiador ??= crearCacheRedis({ url: process.env.REDIS_URL, logger: { warn() {} } });
    await limpiador.listo;
    await limpiador.borrar('tarifa', 'zonas', 'zonas-activas');
    trips ??= await levantarTrips({ variables: { REDIS_URL: process.env.REDIS_URL } });
    cliente ??= crearCliente(trips.url);
    await trips.reiniciar();
  });

  after(async () => {
    await limpiador.borrar('tarifa', 'zonas', 'zonas-activas');
    await limpiador.cerrar();
    await trips.cerrar();
  });

  test('un cambio hecho por fuera de la app no se ve hasta que el administrador guarda la tarifa', async () => {
    const original = await estimar();

    await trips.base.query('UPDATE parametros_tarifa SET por_km_cent = por_km_cent * 2');
    const desdeLaCache = await estimar();
    const guardada = await cliente.pedir('PUT', '/admin/tarifa', { token: tokenDe(admin), cuerpo: { ...TARIFA, porKmCent: TARIFA.porKmCent * 3 } });
    const tras = await estimar();

    assert.equal(desdeLaCache, original);
    assert.equal(guardada.estado, 200);
    assert.ok(tras > original);
  });
});
