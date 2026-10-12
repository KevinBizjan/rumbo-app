import { randomUUID } from 'node:crypto';

export function crearNotificadorPg({ pool, logger }) {
  return {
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
