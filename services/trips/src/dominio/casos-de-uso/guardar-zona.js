import { validarZona } from '../zona.js';

export function crearGuardarZona({ zonas }) {
  return async function guardarZona({ id, nombre, centro, radioM, activa }) {
    validarZona({ nombre, centro, radioM, activa });
    return zonas.guardar({ id, nombre: nombre.trim(), centro, radioM, activa });
  };
}
