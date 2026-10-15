import { crearClienteInterno } from '@rumbo/shared/cliente-interno.js';

// Fallar cerrado: si location no responde o contesta algo inesperado, el dominio recibe "sin datos".
export function crearClienteUbicacionesHttp({ urlBase, claveInterna, timeoutMs, logger }) {
  const pedir = crearClienteInterno({ urlBase, claveInterna, timeoutMs });

  async function consultar(ruta, parametros = {}, { sinDatosEsNormal = false } = {}) {
    const consulta = new URLSearchParams(parametros).toString();
    try {
      const { estado, cuerpo } = await pedir(consulta ? `${ruta}?${consulta}` : ruta);
      if (estado === 200) return cuerpo;
      if (!(estado === 404 && sinDatosEsNormal)) logger.error('location respondió con un error', { ruta, estado });
    } catch (error) {
      logger.error('location no respondió', { ruta, error });
    }
    return null;
  }

  return {
    async buscarCandidatos({ lat, lng, radioM, limite }) {
      const cuerpo = await consultar('/interno/candidatos', { lat, lng, radioM, limite });
      return Array.isArray(cuerpo?.candidatos) ? cuerpo.candidatos : [];
    },

    async obtenerPosicion(choferId) {
      const ruta = `/interno/choferes/${encodeURIComponent(choferId)}/posicion`;
      const cuerpo = await consultar(ruta, {}, { sinDatosEsNormal: true });
      if (!Number.isFinite(cuerpo?.lat) || !Number.isFinite(cuerpo?.lng)) return null;
      return { lat: cuerpo.lat, lng: cuerpo.lng, actualizadoEn: new Date(cuerpo.actualizadoEn) };
    },

    async obtenerRecorrido({ choferId, desde, hasta }) {
      const cuerpo = await consultar('/interno/recorrido', {
        choferId,
        desde: desde.toISOString(),
        hasta: hasta.toISOString(),
      });
      return Number.isFinite(cuerpo?.distanciaM) ? { distanciaM: cuerpo.distanciaM } : null;
    },
  };
}
