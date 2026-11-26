export function crearCacheMemoria({ reloj }) {
  const entradas = new Map();

  return {
    async leer(clave) {
      const entrada = entradas.get(clave);
      if (!entrada) return null;
      if (entrada.venceEn <= reloj.ahora().getTime()) {
        entradas.delete(clave);
        return null;
      }
      return structuredClone(entrada.valor);
    },

    async escribir(clave, valor, ttlS) {
      entradas.set(clave, { valor: structuredClone(valor), venceEn: reloj.ahora().getTime() + ttlS * 1000 });
    },

    async borrar(...claves) {
      for (const clave of claves) entradas.delete(clave);
    },
  };
}
