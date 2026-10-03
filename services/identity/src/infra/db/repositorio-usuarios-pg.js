import { EmailYaRegistrado } from '../../dominio/errores.js';

const COLUMNAS = 'id, email, nombre, rol, password_hash, activo, creado_en';

export function crearRepositorioUsuariosPg(pool) {
  return {
    async crear(usuario) {
      try {
        await pool.query(
          `INSERT INTO usuarios (${COLUMNAS}) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [usuario.id, usuario.email, usuario.nombre, usuario.rol, usuario.passwordHash, usuario.activo, usuario.creadoEn],
        );
      } catch (error) {
        if (error.code === '23505' && error.constraint === 'usuarios_email_key') throw new EmailYaRegistrado();
        throw error;
      }
    },

    async buscarPorEmail(email) {
      const { rows: [fila] } = await pool.query(`SELECT ${COLUMNAS} FROM usuarios WHERE email = $1`, [email]);
      return fila ? aUsuario(fila) : null;
    },

    async buscarPorId(id) {
      const { rows: [fila] } = await pool.query(`SELECT ${COLUMNAS} FROM usuarios WHERE id = $1`, [id]);
      return fila ? aUsuario(fila) : null;
    },
  };
}

function aUsuario(fila) {
  return {
    id: fila.id,
    email: fila.email,
    nombre: fila.nombre,
    rol: fila.rol,
    passwordHash: fila.password_hash,
    activo: fila.activo,
    creadoEn: fila.creado_en,
  };
}
