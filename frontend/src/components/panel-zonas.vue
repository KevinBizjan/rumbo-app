<script setup>
import { computed, onMounted, ref } from 'vue';
import MapaVivo from './mapa-vivo.vue';
import { useSesion } from '../composables/use-sesion.js';
import { mensajeAmable, nuevaClave, pedir } from '../lib/api.js';

const { token } = useSesion();

const CENTRO_POR_DEFECTO = { lat: -27.4512, lng: -58.9867 };
const MARGEN = { arriba: 70, abajo: 40, izquierda: 40, derecha: 60 };

const zonas = ref([]);
const seleccionadaId = ref(null);
const error = ref('');
const aviso = ref('');
const cargando = ref(false);

const seleccionada = computed(() => zonas.value.find((zona) => zona.id === seleccionadaId.value) ?? null);

async function cargar() {
  try {
    zonas.value = (await pedir('trips', 'GET', '/admin/zonas', { token: token.value })).items.map((zona) => ({ ...zona }));
    seleccionadaId.value = zonas.value[0]?.id ?? null;
    error.value = '';
  } catch (falla) {
    error.value = mensajeAmable(falla);
  }
}

function agregar() {
  const nueva = { id: nuevaClave(), nombre: 'Zona nueva', centro: { ...(zonas.value[0]?.centro ?? CENTRO_POR_DEFECTO) }, radioM: 3000, activa: true };
  zonas.value.push(nueva);
  seleccionadaId.value = nueva.id;
  aviso.value = '';
}

function mover(punto) {
  if (seleccionada.value) seleccionada.value.centro = { lat: punto.lat, lng: punto.lng };
}

async function guardar() {
  const { id, nombre, centro, radioM, activa } = seleccionada.value;
  cargando.value = true;
  error.value = '';
  try {
    await pedir('trips', 'PUT', `/admin/zonas/${id}`, { token: token.value, cuerpo: { nombre: nombre.trim(), centro, radioM: Number(radioM), activa } });
    aviso.value = `Zona "${nombre.trim()}" guardada.`;
    await cargar();
    seleccionadaId.value = id;
  } catch (falla) {
    error.value = mensajeAmable(falla);
  } finally {
    cargando.value = false;
  }
}

onMounted(cargar);
</script>

<template>
  <div class="grid gap-5 lg:grid-cols-5">
    <div class="space-y-3 lg:col-span-2">
      <ul class="space-y-2">
        <li v-for="zona in zonas" :key="zona.id">
          <button
            class="flex w-full items-center justify-between rounded-box border-2 px-4 py-3 text-left transition"
            :class="zona.id === seleccionadaId ? 'border-primary bg-base-100 shadow-md' : 'border-transparent bg-base-200 hover:bg-base-300'"
            @click="seleccionadaId = zona.id"
          >
            <span>
              <span class="block font-semibold">{{ zona.nombre }}</span>
              <span class="block text-xs opacity-60">Radio {{ zona.radioM / 1000 }} km</span>
            </span>
            <span class="badge" :class="zona.activa ? 'badge-success' : 'badge-ghost'">{{ zona.activa ? 'Activa' : 'Inactiva' }}</span>
          </button>
        </li>
      </ul>
      <button class="btn btn-outline btn-sm" @click="agregar">Agregar zona</button>

      <form v-if="seleccionada" class="space-y-3 rounded-box bg-base-200 p-4" @submit.prevent="guardar">
        <label class="form-control">
          <span class="mb-1 text-sm font-semibold">Nombre</span>
          <input v-model="seleccionada.nombre" required maxlength="100" class="input input-bordered">
        </label>
        <label class="form-control">
          <span class="mb-1 text-sm font-semibold">Radio (metros)</span>
          <input v-model.number="seleccionada.radioM" type="number" min="1" step="1" required class="input input-bordered">
        </label>
        <label class="flex cursor-pointer items-center justify-between">
          <span class="text-sm font-semibold">Zona activa</span>
          <input v-model="seleccionada.activa" type="checkbox" class="toggle toggle-success">
        </label>
        <p class="text-xs opacity-60">Tocá el mapa para mover el centro de la zona. Centro: {{ seleccionada.centro.lat.toFixed(4) }}, {{ seleccionada.centro.lng.toFixed(4) }}</p>
        <button class="btn btn-primary btn-block" :disabled="cargando">
          <span v-if="cargando" class="loading loading-spinner loading-sm" />
          Guardar zona
        </button>
      </form>

      <div v-if="error" role="alert" class="alert alert-error text-sm"><span>{{ error }}</span></div>
      <div v-if="aviso" role="status" class="alert alert-success text-sm"><span>{{ aviso }}</span></div>
    </div>

    <div class="relative h-96 overflow-hidden rounded-box border border-base-300 lg:col-span-3 lg:h-auto lg:min-h-[28rem]">
      <MapaVivo :zonas="zonas" :margen="MARGEN" :seleccionable="Boolean(seleccionada)" @elegir="mover" />
    </div>
  </div>
</template>
