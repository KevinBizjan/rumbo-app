import { onBeforeUnmount, ref } from 'vue';

export function useAhora(cadaMs = 500) {
  const ahora = ref(Date.now());
  const temporizador = setInterval(() => { ahora.value = Date.now(); }, cadaMs);
  onBeforeUnmount(() => clearInterval(temporizador));
  return ahora;
}
