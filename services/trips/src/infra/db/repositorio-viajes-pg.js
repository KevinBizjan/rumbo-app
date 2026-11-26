import { ChoferOcupado, ViajeNoDisponible } from '../../dominio/errores.js';
import { ESTADOS_NO_TERMINALES } from '../../dominio/estados.js';
import { Viaje } from '../../dominio/viaje.js';

const COLUMNA_DEL_ROL = { pasajero: 'pasajero_id', chofer: 'chofer_id' };

const COLUMNAS = `id, pasajero_id, chofer_id, estado, origen_lat, origen_lng, destino_lat, destino_lng,
  distancia_est_m, duracion_est_s, precio_estimado_cent, distancia_real_m, duracion_real_s,
  precio_final_cent, base_tarifa_final, programado_para, busqueda_desde, busqueda_iniciada_en,
  lower(ventana) AS ventana_inicio, upper(ventana) AS ventana_fin, cancelado_por, motivo_cancelacion,
  creado_en, asignado_en, iniciado_en, finalizado_en, actualizado_en, version`;

// `sinBloqueo` existe solo para BLOQUEO_VIAJES=off: bloquearPorId lee sin retener la fila y guardar escribe por id.
export function crearRepositorioViajesPg(consultor, { sinBloqueo = false } = {}) {
  const bloqueo = sinBloqueo ? '' : ' FOR UPDATE';
  const versionEsperada = (viaje) => (sinBloqueo ? null : viaje.version);

  return {
    async crear(viaje) {
      try {
        const { rows: [fila] } = await consultor.query(
          `INSERT INTO viajes (
             id, pasajero_id, chofer_id, estado, origen_lat, origen_lng, destino_lat, destino_lng,
             distancia_est_m, duracion_est_s, precio_estimado_cent, distancia_real_m, duracion_real_s,
             precio_final_cent, base_tarifa_final, programado_para, busqueda_desde, busqueda_iniciada_en,
             ventana, cancelado_por, motivo_cancelacion, creado_en, asignado_en, iniciado_en,
             finalizado_en, actualizado_en, version
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
             CASE WHEN $19::timestamptz IS NULL THEN NULL ELSE tstzrange($19::timestamptz, $20::timestamptz) END,
             $21, $22, $23, $24, $25, $26, $27, $28
           ) RETURNING ${COLUMNAS}`,
          [
            viaje.id, viaje.pasajeroId, viaje.choferId, viaje.estado,
            viaje.origen.lat, viaje.origen.lng, viaje.destino.lat, viaje.destino.lng,
            viaje.distanciaEstM, viaje.duracionEstS, viaje.precioEstimadoCent,
            viaje.distanciaRealM, viaje.duracionRealS, viaje.precioFinalCent, viaje.baseTarifaFinal,
            viaje.programadoPara, viaje.busquedaDesde, viaje.busquedaIniciadaEn,
            viaje.ventana?.inicio ?? null, viaje.ventana?.fin ?? null,
            viaje.canceladoPor, viaje.motivoCancelacion,
            viaje.creadoEn, viaje.asignadoEn, viaje.iniciadoEn, viaje.finalizadoEn, viaje.actualizadoEn, viaje.version,
          ],
        );
        return aViaje(fila);
      } catch (error) {
        throw traducirRestriccion(error);
      }
    },

    async buscarPorId(id) {
      const { rows: [fila] } = await consultor.query(`SELECT ${COLUMNAS} FROM viajes WHERE id = $1`, [id]);
      return fila ? aViaje(fila) : null;
    },

    async bloquearPorId(id) {
      const { rows: [fila] } = await consultor.query(`SELECT ${COLUMNAS} FROM viajes WHERE id = $1${bloqueo}`, [id]);
      return fila ? aViaje(fila) : null;
    },

    async guardar(viaje) {
      try {
        const { rows: [fila] } = await consultor.query(
          `UPDATE viajes SET
             chofer_id = $3, estado = $4, distancia_real_m = $5, duracion_real_s = $6, precio_final_cent = $7,
             base_tarifa_final = $8, busqueda_iniciada_en = $9,
             ventana = CASE WHEN $10::timestamptz IS NULL THEN NULL ELSE tstzrange($10::timestamptz, $11::timestamptz) END,
             cancelado_por = $12, motivo_cancelacion = $13, asignado_en = $14, iniciado_en = $15,
             finalizado_en = $16, actualizado_en = $17, version = version + 1
           WHERE id = $1 AND ($2::integer IS NULL OR version = $2)
           RETURNING ${COLUMNAS}`,
          [
            viaje.id, versionEsperada(viaje), viaje.choferId, viaje.estado,
            viaje.distanciaRealM, viaje.duracionRealS, viaje.precioFinalCent, viaje.baseTarifaFinal, viaje.busquedaIniciadaEn,
            viaje.ventana?.inicio ?? null, viaje.ventana?.fin ?? null,
            viaje.canceladoPor, viaje.motivoCancelacion, viaje.asignadoEn, viaje.iniciadoEn, viaje.finalizadoEn,
            viaje.actualizadoEn,
          ],
        );
        if (!fila) throw new ViajeNoDisponible();
        return aViaje(fila);
      } catch (error) {
        throw traducirRestriccion(error);
      }
    },

    async buscarChoferesOcupados({ choferIds, ventana, incluirActivosAhora = true }) {
      const { rows } = await consultor.query(
        `SELECT DISTINCT chofer_id FROM viajes
         WHERE chofer_id = ANY($1::uuid[])
           AND estado IN ('asignado', 'chofer_en_camino', 'en_curso')
           AND (ventana && tstzrange($2::timestamptz, $3::timestamptz)
                OR ($4::boolean AND (estado <> 'asignado' OR programado_para IS NULL)))`,
        [choferIds, ventana.inicio, ventana.fin, incluirActivosAhora],
      );
      return rows.map((fila) => fila.chofer_id);
    },

    async bloquearConOfertasVencidas({ ahora, limite }) {
      const { rows } = await consultor.query(
        `SELECT ${COLUMNAS} FROM viajes
         WHERE estado IN ('solicitado', 'programado')
           AND EXISTS (
             SELECT 1 FROM ofertas
             WHERE ofertas.viaje_id = viajes.id AND ofertas.estado = 'pendiente' AND ofertas.vence_en <= $1)
         ORDER BY id
         LIMIT $2
         FOR UPDATE SKIP LOCKED`,
        [ahora, limite],
      );
      return rows.map(aViaje);
    },

    async listarDelUsuario({ usuarioId, rol, estado, limite, despuesDe }) {
      const columna = COLUMNA_DEL_ROL[rol];
      if (!columna) throw new Error(`Rol sin viajes propios: ${rol}`);
      // La columna sale de un mapa fijo, nunca del pedido; todo lo demás va como parámetro.
      const { rows } = await consultor.query(
        `SELECT ${COLUMNAS} FROM viajes
         WHERE ${columna} = $1
           AND ($2::text IS NULL OR estado = $2)
           AND ($3::timestamptz IS NULL OR (creado_en, id) < ($3::timestamptz, $4::uuid))
         ORDER BY creado_en DESC, id DESC
         LIMIT $5`,
        [usuarioId, estado, despuesDe?.creadoEn ?? null, despuesDe?.id ?? null, limite],
      );
      return rows.map(aViaje);
    },

    async listarNoTerminales({ estado, limite }) {
      const { rows } = await consultor.query(
        `SELECT ${COLUMNAS} FROM viajes
         WHERE estado = ANY($1::text[]) AND ($2::text IS NULL OR estado = $2)
         ORDER BY creado_en DESC, id DESC
         LIMIT $3`,
        [ESTADOS_NO_TERMINALES, estado, limite],
      );
      return rows.map(aViaje);
    },

    async bloquearProgramadosParaBuscar({ ahora, limite }) {
      const { rows } = await consultor.query(
        `SELECT ${COLUMNAS} FROM viajes
         WHERE estado = 'programado' AND busqueda_iniciada_en IS NULL AND busqueda_desde <= $1
         ORDER BY id
         LIMIT $2
         FOR UPDATE SKIP LOCKED`,
        [ahora, limite],
      );
      return rows.map(aViaje);
    },

    async registrarCobro(cobro) {
      await consultor.query(
        `INSERT INTO cobros (id, viaje_id, monto_cent, estado, referencia, creado_en)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [cobro.id, cobro.viajeId, cobro.montoCent, cobro.estado, cobro.referencia, cobro.creadoEn],
      );
    },

    async buscarCobro(viajeId) {
      const { rows: [fila] } = await consultor.query(
        'SELECT id, viaje_id, monto_cent, estado, referencia, creado_en FROM cobros WHERE viaje_id = $1',
        [viajeId],
      );
      if (!fila) return null;
      return {
        id: fila.id,
        viajeId: fila.viaje_id,
        montoCent: fila.monto_cent,
        estado: fila.estado,
        referencia: fila.referencia,
        creadoEn: fila.creado_en,
      };
    },
  };
}

// 23505 es el índice único parcial y 23P01 la restricción EXCLUDE: las dos significan que el chofer ya está ocupado.
function traducirRestriccion(error) {
  const indiceUnico = error.code === '23505' && error.constraint === 'viajes_un_activo_por_chofer';
  const solapamiento = error.code === '23P01' && error.constraint === 'viajes_sin_solapamiento';
  return indiceUnico || solapamiento ? new ChoferOcupado() : error;
}

function aViaje(fila) {
  return new Viaje({
    id: fila.id,
    pasajeroId: fila.pasajero_id,
    choferId: fila.chofer_id,
    estado: fila.estado,
    origen: { lat: fila.origen_lat, lng: fila.origen_lng },
    destino: { lat: fila.destino_lat, lng: fila.destino_lng },
    distanciaEstM: fila.distancia_est_m,
    duracionEstS: fila.duracion_est_s,
    precioEstimadoCent: fila.precio_estimado_cent,
    distanciaRealM: fila.distancia_real_m,
    duracionRealS: fila.duracion_real_s,
    precioFinalCent: fila.precio_final_cent,
    baseTarifaFinal: fila.base_tarifa_final,
    programadoPara: fila.programado_para,
    busquedaDesde: fila.busqueda_desde,
    busquedaIniciadaEn: fila.busqueda_iniciada_en,
    ventana: fila.ventana_inicio ? { inicio: fila.ventana_inicio, fin: fila.ventana_fin } : null,
    canceladoPor: fila.cancelado_por,
    motivoCancelacion: fila.motivo_cancelacion,
    creadoEn: fila.creado_en,
    asignadoEn: fila.asignado_en,
    iniciadoEn: fila.iniciado_en,
    finalizadoEn: fila.finalizado_en,
    actualizadoEn: fila.actualizado_en,
    version: fila.version,
  });
}
