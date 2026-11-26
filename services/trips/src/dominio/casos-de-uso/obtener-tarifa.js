export function crearObtenerTarifa({ parametros }) {
  return async function obtenerTarifa() {
    return parametros.obtener();
  };
}
