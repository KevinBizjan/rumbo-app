export function crearListarZonasActivas({ zonas }) {
  return async function listarZonasActivas() {
    const activas = await zonas.listarActivas();
    return activas.map(({ id, nombre, centro, radioM }) => ({ id, nombre, centro, radioM }));
  };
}
