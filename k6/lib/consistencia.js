const ACTIVOS = "('asignado', 'chofer_en_camino', 'en_curso')";
const FILAS_VISIBLES = 5;

// Lo que tiene que cumplirse en la base después de cualquier carga, sin importar quién ganó cada carrera.
export const VERIFICACIONES = [
  {
    nombre: 'Ningún chofer con dos viajes activos a la vez',
    // Un chofer puede tener varios programados asignados; lo que no puede es estar ocupado "ahora" con dos viajes.
    consulta: `SELECT chofer_id FROM viajes
      WHERE estado IN ${ACTIVOS} AND (estado <> 'asignado' OR programado_para IS NULL)
      GROUP BY chofer_id HAVING count(*) > 1`,
  },
  {
    nombre: 'Todo viaje activo tiene exactamente su oferta aceptada y ninguna oferta abierta',
    consulta: `SELECT v.id FROM viajes v WHERE v.estado IN ${ACTIVOS} AND (
      (SELECT count(*) FROM ofertas o WHERE o.viaje_id = v.id AND o.estado = 'aceptada' AND o.chofer_id = v.chofer_id) <> 1
      OR EXISTS (SELECT 1 FROM ofertas o WHERE o.viaje_id = v.id AND o.estado IN ('pendiente', 'en_espera')))`,
  },
  {
    nombre: 'Ningún viaje que dejó de buscar chofer conserva ofertas abiertas',
    consulta: `SELECT v.id FROM viajes v WHERE v.estado NOT IN ('solicitado', 'programado') AND EXISTS (
      SELECT 1 FROM ofertas o WHERE o.viaje_id = v.id AND o.estado IN ('pendiente', 'en_espera'))`,
  },
  {
    nombre: 'Ningún viaje con dos ofertas aceptadas',
    consulta: "SELECT viaje_id FROM ofertas WHERE estado = 'aceptada' GROUP BY viaje_id HAVING count(*) > 1",
  },
  {
    nombre: 'Ningún chofer con ventanas de viaje solapadas',
    consulta: `SELECT a.chofer_id, a.id AS primero, b.id AS segundo FROM viajes a
      JOIN viajes b ON a.chofer_id = b.chofer_id AND a.id < b.id
      WHERE a.estado IN ${ACTIVOS} AND b.estado IN ${ACTIVOS} AND a.ventana && b.ventana`,
  },
  {
    nombre: 'Ningún viaje con más de un cobro',
    consulta: 'SELECT viaje_id FROM cobros GROUP BY viaje_id HAVING count(*) > 1',
  },
  {
    nombre: 'Todo viaje finalizado tiene su cobro',
    consulta: `SELECT v.id FROM viajes v WHERE v.estado = 'finalizado'
      AND NOT EXISTS (SELECT 1 FROM cobros c WHERE c.viaje_id = v.id)`,
  },
];

export async function ejecutarVerificaciones(consultor) {
  const resultados = [];
  for (const { nombre, consulta } of VERIFICACIONES) {
    const { rows } = await consultor.query(consulta);
    resultados.push({ nombre, ok: rows.length === 0, cantidad: rows.length, ejemplos: rows.slice(0, FILAS_VISIBLES) });
  }
  return resultados;
}

export function resumirVerificaciones(resultados) {
  const fallas = resultados.filter((resultado) => !resultado.ok).length;
  const lineas = resultados.flatMap((resultado) => (resultado.ok
    ? [`[ok]    ${resultado.nombre}`]
    : [`[falla] ${resultado.nombre}: ${resultado.cantidad} caso(s)`, ...resultado.ejemplos.map((fila) => `          ${JSON.stringify(fila)}`)]));
  const final = fallas === 0 ? 'El dato final en la base es consistente.' : `${fallas} verificación(es) fallaron: la base quedó inconsistente.`;
  return { lineas, final, fallas };
}
