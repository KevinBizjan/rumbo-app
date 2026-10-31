import { computed, ref } from 'vue';
import { nuevaClave, pedir } from '../lib/api.js';
import { cerrarSesion, guardarSesion, leerSesion } from '../lib/sesion.js';

const sesion = ref(leerSesion());

async function entrar(email, password) {
  const nueva = await pedir('identity', 'POST', '/auth/login', { cuerpo: { email, password } });
  guardarSesion(nueva);
  sesion.value = leerSesion();
  return sesion.value;
}

async function registrar({ nombre, email, password, rol }) {
  await pedir('identity', 'POST', '/auth/registro', { cuerpo: { nombre, email, password, rol }, clave: nuevaClave() });
  return entrar(email, password);
}

function salir() {
  cerrarSesion();
  sesion.value = null;
}

export function useSesion() {
  return {
    sesion,
    usuario: computed(() => sesion.value?.usuario ?? null),
    token: computed(() => sesion.value?.token ?? null),
    entrar,
    registrar,
    salir,
  };
}
