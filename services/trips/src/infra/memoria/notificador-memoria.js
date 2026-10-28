import { randomUUID } from 'node:crypto';

export function crearNotificadorMemoria({ reloj } = {}) {
  const avisos = [];
  const registros = [];

  return {
    avisos,

    async notificar(aviso) {
      avisos.push({ ...aviso });
      registros.push({
        id: randomUUID(),
        usuarioId: aviso.usuarioId,
        tipo: aviso.tipo,
        mensaje: aviso.mensaje,
        viajeId: aviso.viajeId,
        leida: false,
        creadoEn: reloj ? reloj.ahora() : new Date(),
      });
    },

    async listarDelUsuario({ usuarioId, limite }) {
      return registros
        .filter((registro) => registro.usuarioId === usuarioId)
        .reverse()
        .slice(0, limite)
        .map((registro) => ({
          id: registro.id,
          tipo: registro.tipo,
          mensaje: registro.mensaje,
          viajeId: registro.viajeId,
          leida: registro.leida,
          creadoEn: registro.creadoEn,
        }));
    },
  };
}
