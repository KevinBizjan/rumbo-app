const MINIMOS = [
  { base: 'identity', consulta: 'SELECT count(*)::int AS cantidad FROM usuarios', etiqueta: 'usuarios', minimo: 9 },
  { base: 'trips', consulta: 'SELECT count(*)::int AS cantidad FROM choferes', etiqueta: 'choferes', minimo: 5 },
  { base: 'trips', consulta: 'SELECT count(*)::int AS cantidad FROM parametros_tarifa', etiqueta: 'parametros_tarifa', minimo: 1 },
  { base: 'trips', consulta: 'SELECT count(*)::int AS cantidad FROM zonas', etiqueta: 'zonas', minimo: 1 },
];

export async function comprobarDatos({ contar }) {
  const faltantes = [];
  for (const { base, consulta, etiqueta, minimo } of MINIMOS) {
    try {
      const cantidad = await contar(base, consulta);
      if (cantidad < minimo) faltantes.push(`${base}.${etiqueta}: hay ${cantidad} y se esperaban al menos ${minimo}`);
    } catch (error) {
      faltantes.push(`${base}.${etiqueta}: no se pudo consultar (${error.message})`);
    }
  }
  const nombre = 'Datos de prueba cargados (usuarios, choferes, tarifa y zona)';
  return faltantes.length === 0 ? { nombre, estado: 'ok' } : { nombre, estado: 'falla', detalle: faltantes };
}
