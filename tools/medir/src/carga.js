import autocannon from 'autocannon';
import { resumir } from '@rumbo/simulador/percentiles.js';

// autocannon no informa p95, así que se toma el tiempo de cada respuesta y los percentiles se calculan acá.
export async function medirEndpoint({ opciones, duracionS }) {
  const tiempos = [];
  const estados = {};
  const instancia = autocannon({ ...opciones, duration: duracionS });
  instancia.on('response', (cliente, estado, bytes, milisegundos) => {
    tiempos.push(milisegundos);
    estados[estado] = (estados[estado] ?? 0) + 1;
  });
  const resultado = await instancia;
  return {
    latenciaMs: resumir(tiempos),
    estados,
    errores: resultado.errors + resultado.timeouts,
    pedidosPorSegundo: resultado.requests.average,
  };
}
