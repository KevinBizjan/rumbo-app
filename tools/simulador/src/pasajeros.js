import { CENTRO_RESISTENCIA, desplazar, puntoAleatorio } from './geografia.js';
import { dormir } from './espera.js';

const RADIO_ORIGEN_M = 3000;
const DISTANCIA_VIAJE_M = 1500;
const ESPERA_ASIGNACION_MAX_MS = 60_000;
const SONDEO_MS = 200;
const ESTADOS_ASIGNADOS = new Set(['asignado', 'chofer_en_camino', 'en_curso', 'finalizado']);

// Los pasajeros piden viajes a un ritmo fijo y miden cuánto tarda cada uno en tener chofer.
export function crearPasajeros({ pasajeros, urls, pedir, registro, viajesPorMin, senal, azar = Math.random }) {
  let siguiente = 0;
  const seguimientos = new Set();

  async function pedirViaje() {
    const { token } = pasajeros[siguiente++ % pasajeros.length];
    const origen = puntoAleatorio(CENTRO_RESISTENCIA, RADIO_ORIGEN_M, azar);
    const destino = desplazar(origen, { norteM: DISTANCIA_VIAJE_M, esteM: 0 });
    const inicio = performance.now();
    const { estado, cuerpo } = await pedir('solicitud', {
      url: `${urls.trips}/viajes`, metodo: 'POST', token, cuerpo: { origen, destino }, conClave: true,
    });
    if (estado !== 201) return;
    registro.contar('viajes_pedidos');
    if (cuerpo.estado === 'sin_choferes_disponibles') return registro.contar('sin_choferes');
    const seguimiento = esperarAsignacion({ viajeId: cuerpo.id, token, inicio }).finally(() => seguimientos.delete(seguimiento));
    seguimientos.add(seguimiento);
  }

  // Mide hasta la primera vez que se ve el viaje asignado, con la resolución del sondeo.
  async function esperarAsignacion({ viajeId, token, inicio }) {
    while (!senal.aborted && performance.now() - inicio < ESPERA_ASIGNACION_MAX_MS) {
      await dormir(SONDEO_MS, senal);
      const { estado, cuerpo } = await pedir('consulta', { url: `${urls.trips}/viajes/${viajeId}`, token });
      if (estado !== 200) continue;
      if (ESTADOS_ASIGNADOS.has(cuerpo.estado)) return registro.medir('asignacion', performance.now() - inicio);
      if (cuerpo.estado !== 'solicitado') return registro.contar(`sin_asignar_${cuerpo.estado}`);
    }
    registro.contar(senal.aborted ? 'sin_asignar_al_terminar' : 'sin_asignar_timeout');
  }

  return {
    async correr() {
      const cadaMs = 60_000 / viajesPorMin;
      while (!senal.aborted) {
        pedirViaje();
        await dormir(cadaMs, senal);
      }
      await Promise.all(seguimientos);
    },
  };
}
