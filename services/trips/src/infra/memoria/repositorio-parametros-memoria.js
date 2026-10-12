import { ServicioNoDisponible } from '../../dominio/errores.js';

export function crearRepositorioParametrosMemoria(parametrosIniciales = null) {
  let vigentes = parametrosIniciales && structuredClone(parametrosIniciales);

  return {
    async obtener() {
      if (!vigentes) throw new ServicioNoDisponible('La tarifa todavía no está configurada');
      return structuredClone(vigentes);
    },

    async guardar(parametros) {
      vigentes = structuredClone(parametros);
      return structuredClone(vigentes);
    },
  };
}
