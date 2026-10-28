export function avisoSinChoferes(viaje) {
  const detalle = viaje.programadoPara ? 'tu viaje programado' : 'tu viaje';
  return { tipo: 'sin_choferes_disponibles', mensaje: `No encontramos un chofer disponible para ${detalle}` };
}
