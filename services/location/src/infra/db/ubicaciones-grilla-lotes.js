import { crearGrilla } from '../../dominio/grilla.js';
import { estaVigente } from '../../dominio/ubicacion.js';

// Versión final: el pedido solo toca la grilla y un buffer; la base se escribe aparte, un lote por intervalo.
export function crearUbicacionesGrillaLotes({ pool, logger, celdaM, ttlS, flushMs }) {
  const grilla = crearGrilla({ celdaM, ttlS });
  let historialPendiente = [];
  const ultimasPendientes = new Map();
  let escrituras = Promise.resolve();
  let temporizador;

  function guardarPendiente(punto) {
    if (punto.enHistorial) historialPendiente.push(punto);
    // Un solo punto por chofer: el UPSERT en lote no admite la misma fila dos veces.
    const previo = ultimasPendientes.get(punto.choferId);
    if (!previo || previo.registradoEn <= punto.registradoEn) ultimasPendientes.set(punto.choferId, punto);
  }

  // Encadenar las escrituras garantiza que quien espera `vaciar` ve también lo que un vaciado en curso estaba escribiendo.
  function vaciar() {
    const historial = historialPendiente;
    const ultimas = [...ultimasPendientes.values()];
    historialPendiente = [];
    ultimasPendientes.clear();
    escrituras = escrituras.then(() => escribir(historial, ultimas));
    return escrituras;
  }

  async function escribir(historial, ultimas) {
    if (ultimas.length === 0) return;
    try {
      await Promise.all([insertarHistorial(historial), guardarUltimas(ultimas)]);
    } catch (error) {
      logger.error('Falló la escritura del lote de ubicaciones', { error, puntosHistorial: historial.length, choferes: ultimas.length });
    }
  }

  async function insertarHistorial(puntos) {
    if (puntos.length === 0) return;
    await pool.query(
      `INSERT INTO historial_ubicaciones (chofer_id, lat, lng, registrado_en)
       SELECT * FROM unnest($1::uuid[], $2::float8[], $3::float8[], $4::timestamptz[])`,
      columnasDe(puntos),
    );
  }

  async function guardarUltimas(puntos) {
    // El WHERE evita que un lote atrasado pise a una posición más nueva del mismo chofer.
    await pool.query(
      `INSERT INTO ultima_ubicacion (chofer_id, lat, lng, registrado_en)
       SELECT * FROM unnest($1::uuid[], $2::float8[], $3::float8[], $4::timestamptz[])
       ON CONFLICT (chofer_id) DO UPDATE
         SET lat = EXCLUDED.lat, lng = EXCLUDED.lng, registrado_en = EXCLUDED.registrado_en
         WHERE ultima_ubicacion.registrado_en <= EXCLUDED.registrado_en`,
      columnasDe(puntos),
    );
  }

  async function rehidratar() {
    try {
      const { rows } = await pool.query('SELECT chofer_id, lat, lng, registrado_en FROM ultima_ubicacion');
      for (const fila of rows) grilla.actualizar(fila.chofer_id, fila.lat, fila.lng, fila.registrado_en);
    } catch (error) {
      // Sin esquema todavía (antes de `npm run setup`) se arranca vacío: los choferes reenvían cada pocos segundos.
      logger.warn('No se pudo rehidratar la grilla desde la base', { error });
    }
  }

  return {
    async registrar(punto) {
      grilla.actualizar(punto.choferId, punto.lat, punto.lng, punto.registradoEn);
      guardarPendiente(punto);
    },

    async cercanos({ lat, lng, radioM, limite, ahora }) {
      return grilla.buscarCercanos(lat, lng, radioM, limite, ahora);
    },

    async posicion({ choferId, ahora }) {
      const posicion = grilla.posicionDe(choferId);
      return posicion && estaVigente(posicion.registradoEn, ahora, ttlS) ? posicion : null;
    },

    // El historial vive en la base: se vacía el buffer antes de leerlo o borrarlo para no ignorar lo recién registrado.
    async recorrido({ choferId, desde, hasta }) {
      await vaciar();
      const { rows } = await pool.query(
        `SELECT lat, lng, registrado_en FROM historial_ubicaciones
         WHERE chofer_id = $1 AND registrado_en BETWEEN $2 AND $3
         ORDER BY registrado_en, id`,
        [choferId, desde, hasta],
      );
      return rows.map((fila) => ({ lat: fila.lat, lng: fila.lng, registradoEn: fila.registrado_en }));
    },

    async purgar({ antesDe }) {
      await vaciar();
      const { rowCount } = await pool.query('DELETE FROM historial_ubicaciones WHERE registrado_en < $1', [antesDe]);
      return rowCount;
    },

    vaciar,

    async iniciar() {
      await rehidratar();
      temporizador = setInterval(vaciar, flushMs);
    },

    async detener() {
      clearInterval(temporizador);
      await vaciar();
    },
  };
}

function columnasDe(puntos) {
  return [
    puntos.map((punto) => punto.choferId),
    puntos.map((punto) => punto.lat),
    puntos.map((punto) => punto.lng),
    puntos.map((punto) => punto.registradoEn.toISOString()),
  ];
}
