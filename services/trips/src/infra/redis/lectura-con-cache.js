export function crearLecturaConCache({ cache, ttlS, contadores, logger }) {
  async function intentar(operacion, accion) {
    try {
      return await operacion();
    } catch (error) {
      logger.warn('La caché falló; se usa la base', { accion, error });
      return null;
    }
  }

  return {
    async leer(clave, recurso, cargar) {
      const guardado = await intentar(() => cache.leer(clave), 'leer');
      if (guardado !== null) {
        contadores.acierto(recurso);
        return guardado;
      }
      contadores.fallo(recurso);
      const valor = await cargar();
      await intentar(() => cache.escribir(clave, valor, ttlS), 'escribir');
      return valor;
    },

    invalidar(...claves) {
      return intentar(() => cache.borrar(...claves), 'borrar');
    },
  };
}
