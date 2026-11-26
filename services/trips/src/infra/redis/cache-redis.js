import { createClient } from 'redis';

const ESPERA_MAXIMA_DE_RECONEXION_MS = 3000;
const TIMEOUT_DE_CONEXION_MS = 1000;

export function crearCacheRedis({ url, prefijo = 'rumbo:trips:', logger }) {
  const cliente = createClient({
    url,
    disableOfflineQueue: true,
    socket: {
      connectTimeout: TIMEOUT_DE_CONEXION_MS,
      reconnectStrategy: (intentos) => Math.min(intentos * 100, ESPERA_MAXIMA_DE_RECONEXION_MS),
    },
  });
  cliente.on('error', (error) => logger.warn('Redis no responde', { error }));
  const listo = cliente.connect().catch((error) => logger.warn('No se pudo conectar con Redis', { error }));

  return {
    listo,

    async leer(clave) {
      const texto = await cliente.get(prefijo + clave);
      return texto === null ? null : JSON.parse(texto);
    },

    async escribir(clave, valor, ttlS) {
      await cliente.set(prefijo + clave, JSON.stringify(valor), { EX: ttlS });
    },

    async borrar(...claves) {
      await cliente.del(claves.map((clave) => prefijo + clave));
    },

    async cerrar() {
      if (cliente.isReady) await cliente.quit();
      else if (cliente.isOpen) cliente.destroy();
    },
  };
}
