import { NoEncontrado } from '../errores.js';

export function crearCambiarHabilitacion({ uow }) {
  return async function cambiarHabilitacion({ choferId, habilitado }) {
    return uow.ejecutar(async ({ choferes }) => {
      // Mismo bloqueo que toma aceptar-oferta: o se habilita antes de aceptar o la aceptación ve el cambio.
      const chofer = await choferes.bloquearPorId(choferId);
      if (!chofer) throw new NoEncontrado();
      chofer.cambiarHabilitacion(habilitado);
      return choferes.guardar(chofer);
    });
  };
}
