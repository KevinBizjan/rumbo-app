import { randomUUID } from 'node:crypto';

export function crearNotificadorPg({ pool, logger }) {
  return {
    async listarDelUsuario({ usuarioId, limite }) {
      const { rows } = await pool.query(
        `SELECT id, tipo, mensaje, viaje_id, leida, creado_en FROM notificaciones
         WHERE usuario_id = $1 ORDER BY creado_en DESC, id DESC LIMIT $2`,
        [usuarioId, limite],
      );
      return rows.map((fila) => ({
        id: fila.id,
        tipo: fila.tipo,
        mensaje: fila.mensaje,
        viajeId: fila.viaje_id,
        leida: fila.leida,
        creadoEn: fila.creado_en,
      }));
    },

    async notificar({ usuarioId, viajeId, tipo, mensaje }) {
      try {
        await pool.query(
          'INSERT INTO notificaciones (id, usuario_id, viaje_id, tipo, mensaje) VALUES ($1, $2, $3, $4, $5)',
          [randomUUID(), usuarioId, viajeId, tipo, mensaje],
        );
        logger.info('Notificación guardada', { destinatarioId: usuarioId, viajeId, tipo });
      } catch (error) {
        logger.error('No se pudo guardar la notificación', { destinatarioId: usuarioId, viajeId, tipo, error });
      }
    },
  };
}
