import { ServicioNoDisponible } from '../../dominio/errores.js';

const COLUMNAS = 'base_cent, por_km_cent, por_min_cent, minima_cent, distancia_max_m';

export function crearRepositorioParametrosPg(consultor) {
  return {
    async obtener() {
      const { rows: [fila] } = await consultor.query(`SELECT ${COLUMNAS} FROM parametros_tarifa WHERE id = 1`);
      if (!fila) throw new ServicioNoDisponible('La tarifa todavía no está configurada');
      return aParametros(fila);
    },

    async guardar(parametros) {
      const { rows: [fila] } = await consultor.query(
        `INSERT INTO parametros_tarifa (id, ${COLUMNAS}) VALUES (1, $1, $2, $3, $4, $5)
         ON CONFLICT (id) DO UPDATE SET
           base_cent = EXCLUDED.base_cent, por_km_cent = EXCLUDED.por_km_cent, por_min_cent = EXCLUDED.por_min_cent,
           minima_cent = EXCLUDED.minima_cent, distancia_max_m = EXCLUDED.distancia_max_m
         RETURNING ${COLUMNAS}`,
        [parametros.baseCent, parametros.porKmCent, parametros.porMinCent, parametros.minimaCent, parametros.distanciaMaxM],
      );
      return aParametros(fila);
    },
  };
}

function aParametros(fila) {
  return {
    baseCent: fila.base_cent,
    porKmCent: fila.por_km_cent,
    porMinCent: fila.por_min_cent,
    minimaCent: fila.minima_cent,
    distanciaMaxM: fila.distancia_max_m,
  };
}
