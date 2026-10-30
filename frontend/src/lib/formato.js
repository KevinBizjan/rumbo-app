export const ETIQUETA_ESTADO = {
  programado: 'Programado',
  solicitado: 'Buscando chofer',
  asignado: 'Chofer asignado',
  chofer_en_camino: 'Chofer en camino',
  en_curso: 'En viaje',
  finalizado: 'Finalizado',
  cancelado_pasajero: 'Cancelado por el pasajero',
  cancelado_chofer: 'Cancelado por el chofer',
  cancelado_operador: 'Cancelado por el operador',
  sin_choferes_disponibles: 'Sin choferes disponibles',
};

export function precio(centavos) {
  const pesos = Math.trunc(centavos / 100);
  const resto = String(centavos % 100).padStart(2, '0');
  return `$ ${pesos.toLocaleString('es-AR')},${resto}`;
}

export function distancia(metros) {
  if (metros < 1000) return `${metros} m`;
  return `${(metros / 1000).toFixed(1).replace('.', ',')} km`;
}

export function duracion(segundos) {
  const minutos = Math.floor(segundos / 60);
  const resto = segundos % 60;
  return minutos === 0 ? `${resto} s` : `${minutos} min ${resto} s`;
}

export function hora(fecha) {
  return fecha.toLocaleTimeString('es-AR', { hour12: false });
}

export function cortarId(id) {
  return id.slice(0, 8);
}
