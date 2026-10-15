import { crearBuscarCandidatos } from '../../src/dominio/casos-de-uso/buscar-candidatos.js';
import { crearCalcularRecorrido } from '../../src/dominio/casos-de-uso/calcular-recorrido.js';
import { crearObtenerPosicion } from '../../src/dominio/casos-de-uso/obtener-posicion.js';
import { crearPurgarHistorial } from '../../src/dominio/casos-de-uso/purgar-historial.js';
import { crearRegistrarUbicacion } from '../../src/dominio/casos-de-uso/registrar-ubicacion.js';
import { crearPoliticaRetencion } from '../../src/dominio/politica-retencion.js';
import { crearRelojManual } from '../../src/infra/memoria/reloj-manual.js';
import { crearUbicacionesMemoria } from '../../src/infra/memoria/ubicaciones-memoria.js';
import { AHORA } from './geografia.js';

export { AHORA, CENTRO, desplazar } from './geografia.js';

export const CHOFER_A = '00000000-0000-4000-8000-000000000021';
export const CHOFER_B = '00000000-0000-4000-8000-000000000022';
export const CHOFER_C = '00000000-0000-4000-8000-000000000023';

export function prepararDominio({ celdaM = 1000, ttlS = 15, minIntervaloS = 5, retencionDias = 7 } = {}) {
  const reloj = crearRelojManual(AHORA);
  const ubicaciones = crearUbicacionesMemoria({ celdaM, ttlS });
  const politicaRetencion = crearPoliticaRetencion({ minIntervaloS, retencionDias });

  return {
    reloj,
    ubicaciones,
    politicaRetencion,
    registrarUbicacion: crearRegistrarUbicacion({ ubicaciones, politicaRetencion, reloj }),
    buscarCandidatos: crearBuscarCandidatos({ ubicaciones, reloj }),
    obtenerPosicion: crearObtenerPosicion({ ubicaciones, reloj }),
    calcularRecorrido: crearCalcularRecorrido({ ubicaciones }),
    purgarHistorial: crearPurgarHistorial({ ubicaciones, politicaRetencion, reloj }),
  };
}
