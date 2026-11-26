<script setup>
import { onBeforeUnmount, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAhora } from '../composables/use-ahora.js';
import { useNotificaciones } from '../composables/use-notificaciones.js';
import { useSesion } from '../composables/use-sesion.js';
import { hace } from '../lib/formato.js';

const router = useRouter();
const { usuario, token, salir } = useSesion();
const { items, nuevas, iniciar, detener, marcarVistas } = useNotificaciones();
const ahora = useAhora(5000);

const ROLES_CON_NOTIFICACIONES = ['pasajero', 'chofer'];

watch(usuario, (actual) => {
  if (actual && ROLES_CON_NOTIFICACIONES.includes(actual.rol)) iniciar(token.value);
  else detener();
}, { immediate: true });

onBeforeUnmount(detener);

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

    <div v-if="usuario" class="pointer-events-auto flex items-center gap-2">
      <div v-if="ROLES_CON_NOTIFICACIONES.includes(usuario.rol)" class="dropdown dropdown-end">
        <button tabindex="0" class="indicator grid h-11 w-11 place-items-center rounded-full bg-base-100/90 shadow-lg backdrop-blur" aria-label="Notificaciones" @click="marcarVistas">
          <span v-if="nuevas > 0" class="badge indicator-item badge-secondary badge-sm">{{ nuevas }}</span>
          <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
        </button>
        <div tabindex="0" class="dropdown-content mt-2 w-80 max-w-[85vw] rounded-box bg-base-100 p-3 shadow-xl">
          <h2 class="mb-2 px-1 text-sm font-bold">Notificaciones</h2>
          <ul v-if="items.length > 0" class="max-h-80 space-y-2 overflow-y-auto">
            <li v-for="nota in items" :key="nota.id" class="rounded-box bg-base-200 p-3 text-sm">
              <span class="block">{{ nota.mensaje }}</span>
              <span class="text-xs opacity-50">{{ hace(nota.creadoEn, ahora) }}</span>
            </li>
          </ul>
          <p v-else class="px-1 py-4 text-center text-sm opacity-60">Todavía no tenés notificaciones.</p>
        </div>
      </div>

      <div class="dropdown dropdown-end">
        <button tabindex="0" class="flex items-center gap-2 rounded-full bg-base-100/90 py-1.5 pl-1.5 pr-4 shadow-lg backdrop-blur" aria-label="Cuenta">
          <span class="grid h-8 w-8 place-items-center rounded-full bg-secondary text-sm font-bold text-secondary-content">{{ usuario.nombre.slice(0, 1).toUpperCase() }}</span>
          <span class="hidden text-sm font-medium sm:inline">{{ usuario.nombre }}</span>
        </button>
        <ul tabindex="0" class="menu dropdown-content mt-2 w-56 rounded-box bg-base-100 p-2 shadow-xl">
          <li class="menu-title">{{ usuario.nombre }} · {{ usuario.rol }}</li>
          <li v-if="usuario.rol === 'pasajero'"><RouterLink to="/pasajero">Pedir un viaje</RouterLink></li>
          <li v-if="usuario.rol === 'pasajero'"><RouterLink to="/mis-viajes">Mis viajes</RouterLink></li>
          <li><button @click="cerrar">Salir</button></li>
        </ul>
      </div>
    </div>
  </header>
</template>
