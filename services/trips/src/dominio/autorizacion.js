import { ESTADOS_ACTIVOS } from './estados.js';

export function esParticipante(usuario, viaje) {
  if (usuario.rol === 'pasajero') return viaje.esDelPasajero(usuario.id);
  if (usuario.rol === 'chofer') return viaje.esDelChofer(usuario.id);
  return false;
}

// 'completa' ve todo el viaje; 'oferta' es el chofer que solo tiene una oferta vigente y no ve al pasajero.
export function vistaDelViaje(usuario, viaje, { oferta, ahora }) {
  if (usuario.rol === 'operador') return 'completa';
  if (esParticipante(usuario, viaje)) return 'completa';
  if (usuario.rol === 'chofer' && oferta?.estaVigente(ahora)) return 'oferta';
  return null;
}

export function puedeVerViaje(usuario, viaje, contexto) {
  return vistaDelViaje(usuario, viaje, contexto) !== null;
}

export function puedeCancelar(usuario, viaje) {
  return usuario.rol === 'operador' || esParticipante(usuario, viaje);
}

export function puedeOperarComoChofer(usuario, viaje) {
  return usuario.rol === 'chofer' && viaje.esDelChofer(usuario.id);
}

export function puedeVerEventos(usuario, viaje) {
  return esParticipante(usuario, viaje);
}

export function puedeSeguir(usuario, viaje) {
  return esParticipante(usuario, viaje) && ESTADOS_ACTIVOS.includes(viaje.estado);
}
