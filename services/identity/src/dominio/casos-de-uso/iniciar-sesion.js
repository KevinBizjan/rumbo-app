import { CredencialesInvalidas } from '../errores.js';
import { datosPublicos, normalizarEmail } from '../usuario.js';

export function crearIniciarSesion({ usuarios, hasher, emisor }) {
  return async function iniciarSesion({ email, password }) {
    const usuario = await usuarios.buscarPorEmail(normalizarEmail(email));
    // Se verifica siempre, aun sin usuario, para que un email inexistente tarde lo mismo que una contraseña errónea.
    const coincide = await hasher.verificar(usuario?.passwordHash ?? hasher.hashFicticio, password);
    if (!usuario || !coincide || !usuario.activo) throw new CredencialesInvalidas();
    const { token, expiraEn } = await emisor.emitir({ id: usuario.id, rol: usuario.rol });
    return { token, expiraEn, usuario: datosPublicos(usuario) };
  };
}
