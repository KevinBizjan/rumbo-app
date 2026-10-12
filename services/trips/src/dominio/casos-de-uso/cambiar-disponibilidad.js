import { NoEncontrado } from '../errores.js';

export function crearCambiarDisponibilidad({ uow }) {
  return async function cambiarDisponibilidad({ usuario, disponible }) {
    return uow.ejecutar(async ({ choferes }) => {
      const chofer = await choferes.bloquearPorId(usuario.id);
      if (!chofer) throw new NoEncontrado();
      chofer.declararDisponibilidad(disponible);
      return choferes.guardar(chofer);
    });
  };
}
