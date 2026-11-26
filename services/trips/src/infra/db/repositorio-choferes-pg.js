import { Chofer } from '../../dominio/chofer.js';
import { NoEncontrado } from '../../dominio/errores.js';

const COLUMNAS = 'usuario_id, nombre, patente, modelo, habilitado, disponible, creado_en';

export function crearRepositorioChoferesPg(consultor) {
  return {
    async buscarPorId(usuarioId) {
      const { rows: [fila] } = await consultor.query(`SELECT ${COLUMNAS} FROM choferes WHERE usuario_id = $1`, [usuarioId]);
      return fila ? aChofer(fila) : null;
    },

    async bloquearPorId(usuarioId) {
      const { rows: [fila] } = await consultor.query(
        `SELECT ${COLUMNAS} FROM choferes WHERE usuario_id = $1 FOR UPDATE`,
        [usuarioId],
      );
      return fila ? aChofer(fila) : null;
    },

    async buscarDisponibles(usuarioIds) {
      const { rows } = await consultor.query(
        `SELECT ${COLUMNAS} FROM choferes WHERE usuario_id = ANY($1::uuid[]) AND habilitado AND disponible`,
        [usuarioIds],
      );
      return rows.map(aChofer);
    },

    async listar({ habilitado }) {
      const { rows } = await consultor.query(
        `SELECT ${COLUMNAS} FROM choferes WHERE ($1::boolean IS NULL OR habilitado = $1) ORDER BY nombre, usuario_id`,
        [habilitado],
      );
      return rows.map(aChofer);
    },

    async guardarPerfil({ usuarioId, nombre, patente, modelo, ahora }) {
      const { rows: [fila] } = await consultor.query(
        `INSERT INTO choferes (usuario_id, nombre, patente, modelo, creado_en)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (usuario_id) DO UPDATE
           SET nombre = EXCLUDED.nombre, patente = EXCLUDED.patente, modelo = EXCLUDED.modelo
         RETURNING ${COLUMNAS}`,
        [usuarioId, nombre, patente, modelo, ahora],
      );
      return aChofer(fila);
    },

    async guardar(chofer) {
      const { rows: [fila] } = await consultor.query(
        `UPDATE choferes SET habilitado = $2, disponible = $3 WHERE usuario_id = $1 RETURNING ${COLUMNAS}`,
        [chofer.usuarioId, chofer.habilitado, chofer.disponible],
      );
      if (!fila) throw new NoEncontrado();
      return aChofer(fila);
    },
  };
}

function aChofer(fila) {
  return new Chofer({
    usuarioId: fila.usuario_id,
    nombre: fila.nombre,
    patente: fila.patente,
    modelo: fila.modelo,
    habilitado: fila.habilitado,
    disponible: fila.disponible,
    creadoEn: fila.creado_en,
  });
}
