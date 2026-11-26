import { ServicioNoDisponible } from '../../dominio/errores.js';

export function crearCobroMemoria({ estado = 'aprobado' } = {}) {
  const cobros = [];
  let caida = false;

  return {
    cobros,

    async cobrar({ viajeId, montoCent }) {
      if (caida) throw new ServicioNoDisponible('La pasarela de cobro no respondió');
      const referencia = `memoria-${cobros.length + 1}`;
      cobros.push({ viajeId, montoCent, estado, referencia });
      return { estado, referencia };
    },

    caer() {
      caida = true;
    },

    recuperar() {
      caida = false;
    },
  };
}
