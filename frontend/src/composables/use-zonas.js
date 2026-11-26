import { ref } from 'vue';
import { pedir } from '../lib/api.js';

export function useZonas(token) {
  const zonas = ref([]);
  const cargada = ref(false);

  async function cargar() {
    const respuesta = await pedir('trips', 'GET', '/zonas', { token: token.value }).catch(() => null);
    zonas.value = respuesta?.items ?? [];
    cargada.value = true;
  }

  return { zonas, cargada, cargar };
}
