import { randomUUID } from 'node:crypto';
import { puedeOperarComoChofer } from '../autorizacion.js';
import { NoEncontrado } from '../errores.js';
import { eventoDeEstado } from '../eventos.js';
import { calcularTarifa } from '../tarifa.js';

export function crearFinalizarViaje({ viajes, parametros, ubicaciones, pasarela, uow, eventos, reloj }) {
  return async function finalizarViaje({ usuario, viajeId }) {
    const previo = await viajes.buscarPorId(viajeId);
    if (!previo || !puedeOperarComoChofer(usuario, previo)) throw new NoEncontrado();
    previo.exigirTransicion('finalizado');
    // La consulta a location va antes de abrir la transacción: adentro solo se espera a la pasarela.
    const tarifa = await parametros.obtener();
    const recorrido = await ubicaciones.obtenerRecorrido({
      choferId: usuario.id,
      desde: previo.iniciadoEn,
      hasta: reloj.ahora(),
    });

    const { viaje, cobro } = await uow.ejecutar(async ({ viajes: enTransaccion }) => {
      const actual = await enTransaccion.bloquearPorId(viajeId);
      if (!actual || !puedeOperarComoChofer(usuario, actual)) throw new NoEncontrado();
      actual.exigirTransicion('finalizado');
      const ahora = reloj.ahora();
      const cierre = calcularCierre({ viaje: actual, recorrido, tarifa, ahora });
      const respuesta = await pasarela.cobrar({ viajeId, montoCent: cierre.precioFinalCent });
      actual.finalizar({ ...cierre, ahora });
      const guardado = await enTransaccion.guardar(actual);
      const registrado = {
        id: randomUUID(),
        viajeId,
        montoCent: cierre.precioFinalCent,
        estado: respuesta.estado,
        referencia: respuesta.referencia,
        creadoEn: ahora,
      };
      await enTransaccion.registrarCobro(registrado);
      return { viaje: guardado, cobro: registrado };
    });
    eventos.publicar(viaje.id, eventoDeEstado(viaje));
    return { viaje, cobro };
  };
}

function calcularCierre({ viaje, recorrido, tarifa, ahora }) {
  const duracionRealS = Math.round((ahora - viaje.iniciadoEn) / 1000);
  if (!recorrido) {
    return { distanciaRealM: null, duracionRealS, precioFinalCent: viaje.precioEstimadoCent, baseTarifaFinal: 'estimacion' };
  }
  const distanciaRealM = Math.round(recorrido.distanciaM);
  return {
    distanciaRealM,
    duracionRealS,
    precioFinalCent: calcularTarifa(tarifa, { distanciaM: distanciaRealM, duracionS: duracionRealS }),
    baseTarifaFinal: 'recorrido_real',
  };
}
