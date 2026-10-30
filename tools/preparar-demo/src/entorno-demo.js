const VALORES_DE_DEMO = [
  { variable: 'UBICACIONES_MODO', esperado: 'optimizado', motivo: 'es la versión final de la tarea pesada' },
  { variable: 'PROGRAMADO_ANTELACION_MIN', esperado: '2', motivo: 'la variante B se ve en minutos y no en una hora' },
  { variable: 'PROGRAMADO_MIN_ANTICIPACION_MIN', esperado: '4', motivo: 'la variante B se ve en minutos y no en una hora' },
  { variable: 'OFERTA_TTL_S', esperado: '20', motivo: 'solo la escena de la oferta que vence usa 10' },
  { variable: 'OLEADA_TAMANO', esperado: '3', motivo: 'las escenas de aceptación simultánea necesitan tres ofertas a la vez' },
  { variable: 'COBRO_DEMORA_MS', esperado: '0', motivo: 'solo la escena del apagado ordenado usa 5000' },
];

export function revisarEntorno(variables) {
  return VALORES_DE_DEMO
    .filter(({ variable, esperado }) => variables[variable] !== esperado)
    .map(({ variable, esperado, motivo }) => ({ variable, actual: variables[variable] ?? 'sin definir', esperado, motivo }));
}

export function comprobarEntorno(variables) {
  const diferencias = revisarEntorno(variables);
  if (diferencias.length === 0) return { nombre: 'Valores del .env para la demo', estado: 'ok' };
  return {
    nombre: 'Valores del .env para la demo',
    estado: 'aviso',
    detalle: diferencias.map(({ variable, actual, esperado, motivo }) => `${variable}=${actual}, para la demo conviene ${esperado}: ${motivo}`),
  };
}
