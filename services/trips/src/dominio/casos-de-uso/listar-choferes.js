export function crearListarChoferes({ choferes }) {
  return async function listarChoferes({ habilitado = null } = {}) {
    return choferes.listar({ habilitado });
  };
}
