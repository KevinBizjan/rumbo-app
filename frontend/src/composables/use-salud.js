import { onBeforeUnmount, ref } from 'vue';
import { describirCambio, medir, SERVICIOS } from '../lib/salud.js';

const MAXIMO_DE_AVISOS = 30;

export function useSalud({ intervaloMs = 2000 } = {}) {
  const medidas = ref([]);
  const historia = ref([]);
  const anteriores = new Map();

  async function ciclo() {
    const nuevas = await Promise.all(SERVICIOS.map(medir));
    for (const medida of nuevas) {
      const nombre = medida.servicio.nombre;
      const anterior = anteriores.get(nombre);
      if (anterior !== undefined && anterior !== medida.estado) {
        const texto = describirCambio({ nombre, anterior, actual: medida.estado, instante: new Date() });
        historia.value = [{ texto, estado: medida.estado }, ...historia.value].slice(0, MAXIMO_DE_AVISOS);
      }
      anteriores.set(nombre, medida.estado);
    }
    medidas.value = nuevas;
  }

  ciclo();
  const temporizador = setInterval(ciclo, intervaloMs);
  onBeforeUnmount(() => clearInterval(temporizador));

  return { medidas, historia };
}
