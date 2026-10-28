export function crearListarZonas({ zonas }) {
  return async function listarZonas() {
    return zonas.listar();
  };
}
