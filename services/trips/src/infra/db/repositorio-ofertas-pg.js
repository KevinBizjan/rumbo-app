import { NoEncontrado } from '../../dominio/errores.js';
import { Oferta } from '../../dominio/oferta.js';

const COLUMNAS = 'id, viaje_id, chofer_id, orden, oleada, estado, vence_en, creado_en, respondida_en';

export function crearRepositorioOfertasPg(consultor) {
  return {
    async crear(oferta) {
      await consultor.query(
        `INSERT INTO ofertas (${COLUMNAS}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          oferta.id, oferta.viajeId, oferta.choferId, oferta.orden, oferta.oleada,
          oferta.estado, oferta.venceEn, oferta.creadoEn, oferta.respondidaEn,
        ],
      );
    },

    async buscarPorViajeYChofer(viajeId, choferId) {
      const { rows: [fila] } = await consultor.query(
        `SELECT ${COLUMNAS} FROM ofertas WHERE viaje_id = $1 AND chofer_id = $2`,
        [viajeId, choferId],
      );
      return fila ? aOferta(fila) : null;
    },

    async listarDelViaje(viajeId) {
      const { rows } = await consultor.query(`SELECT ${COLUMNAS} FROM ofertas WHERE viaje_id = $1 ORDER BY orden`, [viajeId]);
      return rows.map(aOferta);
    },

    async listarVigentesDelChofer(choferId, ahora) {
      const { rows } = await consultor.query(
        `SELECT ${COLUMNAS} FROM ofertas
         WHERE chofer_id = $1 AND estado = 'pendiente' AND vence_en > $2
         ORDER BY vence_en, viaje_id`,
        [choferId, ahora],
      );
      return rows.map(aOferta);
    },

    async guardar(oferta) {
      const { rowCount } = await consultor.query(
        'UPDATE ofertas SET estado = $2, vence_en = $3, respondida_en = $4 WHERE id = $1',
        [oferta.id, oferta.estado, oferta.venceEn, oferta.respondidaEn],
      );
      if (rowCount === 0) throw new NoEncontrado();
    },

    async cancelarAbiertas(viajeId) {
      await consultor.query(
        "UPDATE ofertas SET estado = 'cancelada' WHERE viaje_id = $1 AND estado IN ('pendiente', 'en_espera')",
        [viajeId],
      );
    },
  };
}

function aOferta(fila) {
  return new Oferta({
    id: fila.id,
    viajeId: fila.viaje_id,
    choferId: fila.chofer_id,
    orden: fila.orden,
    oleada: fila.oleada,
    estado: fila.estado,
    venceEn: fila.vence_en,
    creadoEn: fila.creado_en,
    respondidaEn: fila.respondida_en,
  });
}
