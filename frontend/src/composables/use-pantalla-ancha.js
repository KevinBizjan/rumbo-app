import { onBeforeUnmount, ref } from 'vue';

export function usePantallaAncha(minimoPx = 1024) {
  const consulta = window.matchMedia(`(min-width: ${minimoPx}px)`);
  const ancha = ref(consulta.matches);
  const alCambiar = (evento) => { ancha.value = evento.matches; };
  consulta.addEventListener('change', alCambiar);
  onBeforeUnmount(() => consulta.removeEventListener('change', alCambiar));
  return ancha;
}
