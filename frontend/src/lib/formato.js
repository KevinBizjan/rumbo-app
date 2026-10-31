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

export function segundosHasta(fechaIso, ahora = Date.now()) {
  return Math.max(0, Math.ceil((new Date(fechaIso).getTime() - ahora) / 1000));
}

export function fechaLarga(fechaIso) {
  return new Date(fechaIso).toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' });
}

export function hace(fechaIso, ahora = Date.now()) {
  const segundos = Math.round((ahora - new Date(fechaIso).getTime()) / 1000);
  if (segundos < 0) return 'en el futuro';
  if (segundos < 60) return `hace ${segundos} s`;
  if (segundos < 3600) return `hace ${Math.floor(segundos / 60)} min`;
  if (segundos < 86400) return `hace ${Math.floor(segundos / 3600)} h`;
  return `hace ${Math.floor(segundos / 86400)} d`;
}
