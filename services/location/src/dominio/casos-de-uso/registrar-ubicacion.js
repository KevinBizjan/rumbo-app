import { crearUbicacion } from '../ubicacion.js';

export function crearRegistrarUbicacion({ ubicaciones, politicaRetencion, reloj }) {
  return async function registrarUbicacion({ choferId, lat, lng }) {
    const ubicacion = crearUbicacion({ lat, lng });
    const registradoEn = reloj.ahora();
    const enHistorial = politicaRetencion.admiteEnHistorial(choferId, registradoEn);
    await ubicaciones.registrar({ choferId, ...ubicacion, registradoEn, enHistorial });
  };
}
