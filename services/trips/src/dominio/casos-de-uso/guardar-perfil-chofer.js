import { validarPerfil } from '../chofer.js';

export function crearGuardarPerfilChofer({ choferes, reloj }) {
  return async function guardarPerfilChofer({ usuario, nombre, patente, modelo }) {
    validarPerfil({ nombre, patente, modelo });
    return choferes.guardarPerfil({
      usuarioId: usuario.id,
      nombre: nombre.trim(),
      patente: patente.trim(),
      modelo: modelo.trim(),
      ahora: reloj.ahora(),
    });
  };
}
