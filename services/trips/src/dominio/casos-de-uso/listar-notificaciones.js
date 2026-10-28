const LIMITE = 50;

export function crearListarNotificaciones({ notificador }) {
  return async function listarNotificaciones({ usuario }) {
    return notificador.listarDelUsuario({ usuarioId: usuario.id, limite: LIMITE });
  };
}
