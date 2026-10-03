export function crearStoreIdempotenciaPg(pool) {
  return {
    async reservar(usuarioId, clave, huella) {
      const { rowCount } = await pool.query(
        `INSERT INTO idempotencia (usuario_id, clave, huella, estado)
         VALUES ($1, $2, $3, 'en_proceso')
         ON CONFLICT DO NOTHING`,
        [usuarioId, clave, huella],
      );
      if (rowCount === 1) return { reservada: true };
      const { rows: [fila] } = await pool.query(
        'SELECT huella, estado, codigo_http, respuesta FROM idempotencia WHERE usuario_id = $1 AND clave = $2',
        [usuarioId, clave],
      );
      const registro = fila && { huella: fila.huella, estado: fila.estado, codigoHttp: fila.codigo_http, cuerpo: fila.respuesta };
      return { reservada: false, registro: registro ?? null };
    },

    async completar(usuarioId, clave, { codigoHttp, cuerpo }) {
      await pool.query(
        `UPDATE idempotencia SET estado = 'completada', codigo_http = $3, respuesta = $4
         WHERE usuario_id = $1 AND clave = $2`,
        [usuarioId, clave, codigoHttp, JSON.stringify(cuerpo)],
      );
    },

    async liberar(usuarioId, clave) {
      await pool.query(
        "DELETE FROM idempotencia WHERE usuario_id = $1 AND clave = $2 AND estado = 'en_proceso'",
        [usuarioId, clave],
      );
    },

    async purgarVencidas() {
      const { rowCount } = await pool.query("DELETE FROM idempotencia WHERE creado_en < now() - interval '24 hours'");
      return rowCount;
    },
  };
}
