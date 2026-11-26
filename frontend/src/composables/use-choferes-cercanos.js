import { onBeforeUnmount, ref, watch } from 'vue';
import { pedir } from '../lib/api.js';

const REFRESCO_MS = 6000;
const ESPERA_TRAS_MOVER_MS = 300;

// Consulta los choferes disponibles alrededor del origen mientras la pantalla esté `activa`.
export function useChoferesCercanos({ token, origen, activa }) {
  const autos = ref([]);
  const radioM = ref(null);
  const cargado = ref(false);
  let temporizador = null;
  let espera = null;
  let numeroDeConsulta = 0;

  async function consultar() {
    if (!origen.value || !activa.value) return;
    const numero = ++numeroDeConsulta;
    const ruta = `/choferes/cercanos?lat=${origen.value.lat.toFixed(6)}&lng=${origen.value.lng.toFixed(6)}`;
    const respuesta = await pedir('trips', 'GET', ruta, { token: token.value }).catch(() => null);
    if (numero !== numeroDeConsulta || !respuesta) return;
    autos.value = respuesta.items;
    radioM.value = respuesta.radioM;
    cargado.value = true;
  }

  function detener() {
    clearInterval(temporizador);
    clearTimeout(espera);
    temporizador = null;
  }

  function iniciar() {
    detener();
    consultar();
    temporizador = setInterval(consultar, REFRESCO_MS);
  }

  watch(origen, () => {
    cargado.value = false;
    clearTimeout(espera);
    espera = setTimeout(consultar, ESPERA_TRAS_MOVER_MS);
  });

  watch(activa, (ahora) => {
    if (ahora) iniciar();
    else {
      detener();
      autos.value = [];
    }
  });

  onBeforeUnmount(detener);

  return { autos, radioM, cargado, iniciar };
}
