import path from 'node:path';
import { crearPool } from '@rumbo/shared/db.js';
import { crearBuscarCandidatos } from './dominio/casos-de-uso/buscar-candidatos.js';
import { crearCalcularRecorrido } from './dominio/casos-de-uso/calcular-recorrido.js';
import { crearObtenerPosicion } from './dominio/casos-de-uso/obtener-posicion.js';
import { crearPurgarHistorial } from './dominio/casos-de-uso/purgar-historial.js';
import { crearRegistrarUbicacion } from './dominio/casos-de-uso/registrar-ubicacion.js';
import { crearPoliticaRetencion } from './dominio/politica-retencion.js';
import { crearUbicacionesPgIngenuo } from './infra/db/ubicaciones-pg-ingenuo.js';
import { relojSistema } from './infra/externos/reloj-sistema.js';
import { crearApp } from './infra/http/app.js';
import { crearUbicacionesMemoria } from './infra/memoria/ubicaciones-memoria.js';
import { crearPurgaDiaria } from './infra/purga-diaria.js';

export const carpetaMigraciones = path.join(import.meta.dirname, 'infra', 'db', 'migraciones');

// `externos` permite a los tests fijar el reloj sin tocar el resto.
export function componer({ config, logger, externos = {} }) {
  const pool = crearPool({ url: config.urlBase, logger });
  const reloj = externos.reloj ?? relojSistema;
  const ubicaciones = elegirUbicaciones({ config, pool });
  const politicaRetencion = crearPoliticaRetencion({
    minIntervaloS: config.historialMinIntervaloS,
    retencionDias: config.historialRetencionDias,
  });

  const casosDeUso = {
    registrarUbicacion: crearRegistrarUbicacion({ ubicaciones, politicaRetencion, reloj }),
    buscarCandidatos: crearBuscarCandidatos({ ubicaciones, reloj }),
    obtenerPosicion: crearObtenerPosicion({ ubicaciones, reloj }),
    calcularRecorrido: crearCalcularRecorrido({ ubicaciones }),
    purgarHistorial: crearPurgarHistorial({ ubicaciones, politicaRetencion, reloj }),
  };

  const purga = crearPurgaDiaria({ purgar: casosDeUso.purgarHistorial, logger });
  const app = crearApp({ pool, carpetaMigraciones, casosDeUso, config, logger });
  return {
    app,
    purga,
    alCerrar: async () => {
      purga.detener();
      await pool.end();
    },
  };
}

function elegirUbicaciones({ config, pool }) {
  if (config.modoUbicaciones === 'memoria') {
    return crearUbicacionesMemoria({ celdaM: config.celdaM, ttlS: config.ttlUbicacionS });
  }
  return crearUbicacionesPgIngenuo({ pool, ttlS: config.ttlUbicacionS });
}
