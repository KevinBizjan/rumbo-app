import { crearRelojManual } from '../../src/infra/memoria/reloj-manual.js';
import { crearCacheMemoria } from '../../src/infra/memoria/cache-memoria.js';
import { crearCacheRedis } from '../../src/infra/redis/cache-redis.js';

const TTL_S = 60;
const loggerSilencioso = { debug() {}, info() {}, warn() {}, error() {} };
const contadoresNulos = { acierto() {}, fallo() {} };

export function opcionesConCacheMemoria() {
  return { cache: crearCacheMemoria({ reloj: crearRelojManual('2030-01-01T00:00:00Z') }), ttlS: TTL_S, contadores: contadoresNulos, logger: loggerSilencioso };
}

export async function abrirCacheRedis(prefijo) {
  const cache = crearCacheRedis({ url: process.env.REDIS_URL, prefijo, logger: loggerSilencioso });
  await cache.listo;
  return { cache, opciones: { cache, ttlS: TTL_S, contadores: contadoresNulos, logger: loggerSilencioso } };
}
