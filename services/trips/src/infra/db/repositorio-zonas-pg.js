const COLUMNAS = 'id, nombre, centro_lat, centro_lng, radio_m, activa';

export function crearRepositorioZonasPg(consultor) {
  return {
    async listar() {
      const { rows } = await consultor.query(`SELECT ${COLUMNAS} FROM zonas ORDER BY nombre, id`);
      return rows.map(aZona);
    },

    async listarActivas() {
      const { rows } = await consultor.query(`SELECT ${COLUMNAS} FROM zonas WHERE activa ORDER BY nombre, id`);
      return rows.map(aZona);
    },

    async guardar(zona) {
      const { rows: [fila] } = await consultor.query(
        `INSERT INTO zonas (${COLUMNAS}, actualizado_en) VALUES ($1, $2, $3, $4, $5, $6, now())
         ON CONFLICT (id) DO UPDATE SET
           nombre = EXCLUDED.nombre, centro_lat = EXCLUDED.centro_lat, centro_lng = EXCLUDED.centro_lng,
           radio_m = EXCLUDED.radio_m, activa = EXCLUDED.activa, actualizado_en = now()
         RETURNING ${COLUMNAS}`,
        [zona.id, zona.nombre, zona.centro.lat, zona.centro.lng, zona.radioM, zona.activa],
      );
      return aZona(fila);
    },
  };
}

function aZona(fila) {
  return {
    id: fila.id,
    nombre: fila.nombre,
    centro: { lat: fila.centro_lat, lng: fila.centro_lng },
    radioM: fila.radio_m,
    activa: fila.activa,
  };
}
