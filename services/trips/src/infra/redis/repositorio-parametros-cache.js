import { crearLecturaConCache } from './lectura-con-cache.js';

const CLAVE = 'tarifa';

export function crearRepositorioParametrosConCache({ base, ...opciones }) {
  const lectura = crearLecturaConCache(opciones);

  return {
    obtener: () => lectura.leer(CLAVE, 'tarifa', () => base.obtener()),

    async guardar(parametros) {
      const guardados = await base.guardar(parametros);
      await lectura.invalidar(CLAVE);
      return guardados;
    },
  };
}
