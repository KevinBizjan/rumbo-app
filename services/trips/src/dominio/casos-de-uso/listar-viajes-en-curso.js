const LIMITE = 200;

export function crearListarViajesEnCurso({ viajes }) {
  return async function listarViajesEnCurso({ estado = null } = {}) {
    return viajes.listarNoTerminales({ estado, limite: LIMITE });
  };
}
