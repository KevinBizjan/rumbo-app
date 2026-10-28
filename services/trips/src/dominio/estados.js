export const ESTADOS_ACTIVOS = ['asignado', 'chofer_en_camino', 'en_curso'];

export const ESTADOS_TERMINALES = [
  'finalizado',
  'cancelado_pasajero',
  'cancelado_chofer',
  'cancelado_operador',
  'sin_choferes_disponibles',
];

export const ESTADOS_NO_TERMINALES = ['programado', 'solicitado', ...ESTADOS_ACTIVOS];

export const ESTADOS = [...ESTADOS_NO_TERMINALES, ...ESTADOS_TERMINALES];
