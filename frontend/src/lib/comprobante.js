import { cortarId, distancia, duracion, fechaLarga, precio } from './formato.js';

const TITULOS = {
  pasajero: { aprobado: 'Pago aprobado', rechazado: 'Pago rechazado' },
  chofer: { aprobado: 'Cobro aprobado', rechazado: 'Cobro rechazado' },
};

export function describirPago(cobro, rol) {
  if (!cobro) return { estado: 'pendiente', titulo: 'Viaje completado', detalle: 'Confirmando el pago…' };
  if (cobro.estado === 'aprobado') return { estado: 'aprobado', titulo: TITULOS[rol].aprobado, detalle: 'Viaje completado' };
  return { estado: 'rechazado', titulo: TITULOS[rol].rechazado, detalle: 'El viaje terminó, pero el pago no se aprobó.' };
}

export function importeDelComprobante({ viaje, cobro }) {
  return cobro?.montoCent ?? viaje.precioFinalCent;
}

export function lineasDelComprobante({ viaje, cobro, chofer, rol }) {
  const lineas = [
    ['Viaje', cortarId(viaje.id)],
    ['Fecha', fechaLarga(cobro?.creadoEn ?? viaje.finalizadoEn)],
  ];
  if (rol === 'pasajero' && chofer) lineas.push(['Chofer', `${chofer.nombre} · ${chofer.modelo} · ${chofer.patente}`]);
  lineas.push(['Distancia', viaje.distanciaRealM === null ? `${distancia(viaje.distanciaEstM)} (estimada)` : distancia(viaje.distanciaRealM)]);
  if (viaje.duracionRealS !== null) lineas.push(['Duración', duracion(viaje.duracionRealS)]);
  lineas.push(['Precio calculado', viaje.baseTarifaFinal === 'recorrido_real' ? 'Por el recorrido real' : 'Por la estimación']);
  if (cobro) lineas.push(['Referencia del pago', cobro.referencia]);
  return lineas;
}

export function textoDelComprobante(datos) {
  const { titulo } = describirPago(datos.cobro, datos.rol);
  const cuerpo = lineasDelComprobante(datos).map(([etiqueta, valor]) => `${etiqueta}: ${valor}`);
  return [`Rumbo - ${titulo}`, `Importe: ${precio(importeDelComprobante(datos))}`, ...cuerpo].join('\n');
}
