<script setup>
import { computed, onMounted, ref } from 'vue';
import InsigniaEstado from '../components/insignia-estado.vue';
import { useAhora } from '../composables/use-ahora.js';
import { useSesion } from '../composables/use-sesion.js';
import { mensajeAmable, nuevaClave, pedir } from '../lib/api.js';
import { cortarId, distancia, fechaLarga, hace, precio } from '../lib/formato.js';

const { token } = useSesion();
const ahora = useAhora(10000);

const viajes = ref([]);
const siguiente = ref(null);
const pestana = ref('todos');
const cargando = ref(false);
const error = ref('');
const aviso = ref('');

const visibles = computed(() => (pestana.value === 'agendados' ? viajes.value.filter((viaje) => viaje.estado === 'programado') : viajes.value));

async function cargar({ mas = false } = {}) {
  const ruta = mas && siguiente.value ? `/viajes?limite=10&desde=${encodeURIComponent(siguiente.value)}` : '/viajes?limite=10';
  cargando.value = true;
  try {
    const pagina = await pedir('trips', 'GET', ruta, { token: token.value });
    viajes.value = mas ? [...viajes.value, ...pagina.items] : pagina.items;
    siguiente.value = pagina.siguiente;
    error.value = '';
  } catch (falla) {
    error.value = mensajeAmable(falla);
  } finally {
    cargando.value = false;
  }
}

async function cancelar(viaje) {
  aviso.value = '';
  try {
    await pedir('trips', 'POST', `/viajes/${viaje.id}/cancelar`, { token: token.value, cuerpo: {}, clave: nuevaClave() });
    aviso.value = `Cancelaste el viaje ${cortarId(viaje.id)}.`;
    await cargar();
  } catch (falla) {
    error.value = mensajeAmable(falla);
  }
}

const cuando = (viaje) => (viaje.programadoPara ? `Para el ${fechaLarga(viaje.programadoPara)}` : hace(viaje.creadoEn, ahora.value));
const precioDe = (viaje) => precio(viaje.precioFinalCent ?? viaje.precioEstimadoCent);
const puedeCancelar = (viaje) => ['programado', 'solicitado', 'asignado', 'chofer_en_camino'].includes(viaje.estado);

onMounted(cargar);
</script>

<template>
  <main class="mx-auto max-w-3xl px-4 pb-10 pt-24 sm:px-6">
    <div class="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-3xl font-extrabold tracking-tight">Mis viajes</h1>
        <p class="mt-1 opacity-60">Tus viajes agendados y el historial.</p>
      </div>
      <RouterLink to="/pasajero" class="btn btn-primary">Pedir un viaje</RouterLink>
    </div>

    <div role="tablist" class="tabs tabs-boxed mb-5 w-full sm:w-fit">
      <button role="tab" class="tab flex-1 sm:px-8" :class="{ 'tab-active': pestana === 'todos' }" @click="pestana = 'todos'">Todos</button>
      <button role="tab" class="tab flex-1 sm:px-8" :class="{ 'tab-active': pestana === 'agendados' }" @click="pestana = 'agendados'">Agendados</button>
    </div>

    <div v-if="error" role="alert" class="alert alert-error mb-4 text-sm"><span>{{ error }}</span></div>
    <div v-if="aviso" role="status" class="alert alert-success mb-4 text-sm"><span>{{ aviso }}</span></div>

    <p v-if="visibles.length === 0 && !cargando" class="rounded-box bg-base-200 p-8 text-center opacity-70">
      {{ pestana === 'agendados' ? 'No tenés viajes agendados.' : 'Todavía no hiciste ningún viaje.' }}
    </p>

    <ul class="space-y-3">
      <li v-for="viaje in visibles" :key="viaje.id" class="rounded-box border border-base-300 bg-base-100 p-4 shadow-sm">
        <div class="flex items-center justify-between gap-3">
          <InsigniaEstado :estado="viaje.estado" />
          <span class="text-xl font-extrabold tracking-tight">{{ precioDe(viaje) }}</span>
        </div>
        <div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span class="font-medium">{{ cuando(viaje) }}</span>
          <span class="opacity-60">{{ distancia(viaje.distanciaEstM) }} · Viaje {{ cortarId(viaje.id) }}</span>
        </div>
        <div v-if="viaje.motivoCancelacion" class="mt-2 text-sm opacity-60">Motivo: {{ viaje.motivoCancelacion }}</div>
        <div v-if="puedeCancelar(viaje) || viaje.estado === 'en_curso'" class="mt-3 flex gap-2">
          <RouterLink v-if="viaje.estado !== 'programado'" to="/pasajero" class="btn btn-sm btn-primary">Ver en el mapa</RouterLink>
          <button v-if="puedeCancelar(viaje)" class="btn btn-sm btn-outline btn-error" @click="cancelar(viaje)">Cancelar viaje</button>
        </div>
      </li>
    </ul>

    <div v-if="siguiente" class="mt-5 text-center">
      <button class="btn btn-ghost" :disabled="cargando" @click="cargar({ mas: true })">Ver viajes más antiguos</button>
    </div>
  </main>
</template>
