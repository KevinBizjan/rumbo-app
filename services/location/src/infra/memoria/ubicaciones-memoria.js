import { crearGrilla } from '../../dominio/grilla.js';
import { estaVigente } from '../../dominio/ubicacion.js';

export function crearUbicacionesMemoria({ celdaM, ttlS }) {
  const grilla = crearGrilla({ celdaM, ttlS });
  const historial = [];

  return {
    async registrar({ choferId, lat, lng, registradoEn, enHistorial }) {
      grilla.actualizar(choferId, lat, lng, registradoEn);
      if (enHistorial) historial.push({ choferId, lat, lng, registradoEn });
    },

    async cercanos({ lat, lng, radioM, limite, ahora }) {
      return grilla.buscarCercanos(lat, lng, radioM, limite, ahora);
    },

    async posicion({ choferId, ahora }) {
      const posicion = grilla.posicionDe(choferId);
      return posicion && estaVigente(posicion.registradoEn, ahora, ttlS) ? posicion : null;
    },

    async recorrido({ choferId, desde, hasta }) {
      return historial
        .filter((punto) => punto.choferId === choferId && punto.registradoEn >= desde && punto.registradoEn <= hasta)
        .sort((a, b) => a.registradoEn - b.registradoEn)
        .map(({ lat, lng, registradoEn }) => ({ lat, lng, registradoEn }));
    },

    async purgar({ antesDe }) {
      const conservados = historial.filter((punto) => punto.registradoEn >= antesDe);
      const eliminados = historial.length - conservados.length;
      historial.splice(0, historial.length, ...conservados);
      return eliminados;
    },
  };
}
