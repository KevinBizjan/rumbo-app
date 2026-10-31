import { mount } from '@vue/test-utils';
import { h } from 'vue';
import { useSesion } from '../../src/composables/use-sesion.js';

const RouterLinkFalso = {
  props: ['to'],
  setup: (props, { slots }) => () => h('a', { href: props.to }, slots.default?.()),
};

export const TOKEN_DE_PRUEBA = 'token-de-prueba';

export function montar(componente, opciones = {}) {
  return mount(componente, { ...opciones, global: { stubs: { RouterLink: RouterLinkFalso }, ...opciones.global } });
}

// Monta un componente vacío que ejecuta el composable en su setup, como lo haría una vista, y así onBeforeUnmount funciona.
export function montarComposable(fabrica) {
  let resultado;
  const envoltorio = mount({ setup() { resultado = fabrica(); return () => null; } });
  return { resultado, envoltorio };
}

export function iniciarSesionDePrueba(rol = 'pasajero') {
  const { sesion } = useSesion();
  sesion.value = { token: TOKEN_DE_PRUEBA, expiraEn: '2999-01-01T00:00:00.000Z', usuario: { id: 'u1', nombre: 'Ana', rol } };
}

export function cerrarSesionDePrueba() {
  useSesion().sesion.value = null;
}
