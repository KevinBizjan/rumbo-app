import { validarPassword } from '../politica-password.js';
import { crearUsuario, datosPublicos, validarRolRegistrable } from '../usuario.js';

export function crearRegistrarUsuario({ usuarios, hasher, reloj }) {
  return async function registrarUsuario({ email, password, nombre, rol }) {
    validarRolRegistrable(rol);
    validarPassword(password);
    const passwordHash = await hasher.hashear(password);
    const usuario = crearUsuario({ email, nombre, rol, passwordHash, ahora: reloj.ahora() });
    await usuarios.crear(usuario);
    return datosPublicos(usuario);
  };
}
