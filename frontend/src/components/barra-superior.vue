<script setup>
import { useRouter } from 'vue-router';
import { useSesion } from '../composables/use-sesion.js';

const router = useRouter();
const { usuario, salir } = useSesion();

function cerrar() {
  salir();
  router.push('/');
}
</script>

<template>
  <header class="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between gap-3 p-3 sm:p-4">
    <RouterLink to="/" class="pointer-events-auto flex items-center gap-2 rounded-full bg-base-100/90 py-2 pl-3 pr-4 shadow-lg backdrop-blur">
      <span class="grid h-7 w-7 place-items-center rounded-full bg-primary text-sm font-black text-primary-content">R</span>
      <span class="text-lg font-extrabold tracking-tight">Rumbo</span>
    </RouterLink>

    <div v-if="usuario" class="dropdown dropdown-end pointer-events-auto">
      <button tabindex="0" class="flex items-center gap-2 rounded-full bg-base-100/90 py-1.5 pl-1.5 pr-4 shadow-lg backdrop-blur" aria-label="Cuenta">
        <span class="grid h-8 w-8 place-items-center rounded-full bg-secondary text-sm font-bold text-secondary-content">{{ usuario.nombre.slice(0, 1).toUpperCase() }}</span>
        <span class="hidden text-sm font-medium sm:inline">{{ usuario.nombre }}</span>
      </button>
      <ul tabindex="0" class="menu dropdown-content mt-2 w-56 rounded-box bg-base-100 p-2 shadow-xl">
        <li class="menu-title">{{ usuario.nombre }} · {{ usuario.rol }}</li>
        <li><button @click="cerrar">Salir</button></li>
      </ul>
    </div>
  </header>
</template>
