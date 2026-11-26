import { EmailYaRegistrado } from '../../dominio/errores.js';

export function crearRepositorioUsuariosMemoria() {
  const porId = new Map();

  return {
    // Sin await entre buscar el email y guardar: el event loop no intercala otro registro.
    async crear(usuario) {
      for (const existente of porId.values()) {
        if (existente.email === usuario.email) throw new EmailYaRegistrado();
      }
      porId.set(usuario.id, structuredClone(usuario));
    },

    async buscarPorEmail(email) {
      for (const usuario of porId.values()) {
        if (usuario.email === email) return structuredClone(usuario);
      }
      return null;
    },

    async buscarPorId(id) {
      const usuario = porId.get(id);
      return usuario ? structuredClone(usuario) : null;
    },
  };
}
