import { compararPorDistancia, distanciaEnMetros } from '../../dominio/distancia.js';

// Versión ingenua a propósito: dos consultas por pedido y búsqueda que trae todas las posiciones vigentes.
export function crearUbicacionesPgIngenuo({ pool, ttlS }) {
  return {
    async registrar({ choferId, lat, lng, registradoEn, enHistorial }) {
      if (enHistorial) {
        await pool.query(
          'INSERT INTO historial_ubicaciones (chofer_id, lat, lng, registrado_en) VALUES ($1, $2, $3, $4)',
          [choferId, lat, lng, registradoEn],
        );
      }
      // El WHERE evita que un pedido atrasado pise a uno más nuevo del mismo chofer.
      await pool.query(
        `INSERT INTO ultima_ubicacion (chofer_id, lat, lng, registrado_en) VALUES ($1, $2, $3, $4)
         ON CONFLICT (chofer_id) DO UPDATE
           SET lat = EXCLUDED.lat, lng = EXCLUDED.lng, registrado_en = EXCLUDED.registrado_en
           WHERE ultima_ubicacion.registrado_en <= EXCLUDED.registrado_en`,
        [choferId, lat, lng, registradoEn],
      );
    },

    async cercanos({ lat, lng, radioM, limite, ahora }) {
      const { rows } = await pool.query(
        'SELECT chofer_id, lat, lng FROM ultima_ubicacion WHERE registrado_en >= $1',
        [vigenteDesde(ahora, ttlS)],
      );
      return rows
        .map((fila) => ({ choferId: fila.chofer_id, distanciaM: distanciaEnMetros({ lat, lng }, fila), lat: fila.lat, lng: fila.lng }))
        .filter((candidato) => candidato.distanciaM <= radioM)
        .sort(compararPorDistancia)
        .slice(0, limite);
    },

    async posicion({ choferId, ahora }) {
      const { rows: [fila] } = await pool.query(
        'SELECT lat, lng, registrado_en FROM ultima_ubicacion WHERE chofer_id = $1 AND registrado_en >= $2',
        [choferId, vigenteDesde(ahora, ttlS)],
      );
      return fila ? { lat: fila.lat, lng: fila.lng, registradoEn: fila.registrado_en } : null;
    },

    async recorrido({ choferId, desde, hasta }) {
      const { rows } = await pool.query(
        `SELECT lat, lng, registrado_en FROM historial_ubicaciones
         WHERE chofer_id = $1 AND registrado_en BETWEEN $2 AND $3
         ORDER BY registrado_en, id`,
        [choferId, desde, hasta],
      );
      return rows.map((fila) => ({ lat: fila.lat, lng: fila.lng, registradoEn: fila.registrado_en }));
    },

    async purgar({ antesDe }) {
      const { rowCount } = await pool.query('DELETE FROM historial_ubicaciones WHERE registrado_en < $1', [antesDe]);
      return rowCount;
    },
  };
}

function vigenteDesde(ahora, ttlS) {
  return new Date(ahora.getTime() - ttlS * 1000);
}
