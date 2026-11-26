<script setup>
import { computed, onMounted, ref } from 'vue';
import { useSesion } from '../composables/use-sesion.js';
import { mensajeAmable, pedir } from '../lib/api.js';

const { token } = useSesion();

const choferes = ref([]);
const filtro = ref('');
const error = ref('');
const cambiando = ref(null);

const habilitados = computed(() => choferes.value.filter((chofer) => chofer.habilitado).length);
const disponibles = computed(() => choferes.value.filter((chofer) => chofer.disponible).length);

async function cargar() {
  const consulta = filtro.value === '' ? '' : `?habilitado=${filtro.value}`;
  try {
    choferes.value = (await pedir('trips', 'GET', `/choferes${consulta}`, { token: token.value })).items;
    error.value = '';
  } catch (falla) {
    error.value = mensajeAmable(falla);
  }
}

async function cambiar(chofer, habilitado) {
  cambiando.value = chofer.id;
  try {
    await pedir('trips', 'PATCH', `/choferes/${chofer.id}/habilitacion`, { token: token.value, cuerpo: { habilitado } });
    await cargar();
  } catch (falla) {
    error.value = mensajeAmable(falla);
  } finally {
    cambiando.value = null;
  }
}

onMounted(cargar);
</script>

<template>
  <div class="space-y-4">
    <div class="stats w-full overflow-hidden bg-base-200 sm:w-auto">
      <div class="stat px-5 py-3">
        <div class="stat-title">Choferes</div>
        <div class="stat-value text-3xl">{{ choferes.length }}</div>
      </div>
      <div class="stat px-5 py-3">
        <div class="stat-title">Habilitados</div>
        <div class="stat-value text-3xl">{{ habilitados }}</div>
      </div>
      <div class="stat px-5 py-3">
        <div class="stat-title">Disponibles</div>
        <div class="stat-value text-3xl text-success">{{ disponibles }}</div>
      </div>
    </div>

    <select v-model="filtro" class="select select-bordered w-full sm:w-64" aria-label="Filtrar choferes" @change="cargar">
      <option value="">Todos</option>
      <option value="true">Habilitados</option>
      <option value="false">Sin habilitar</option>
    </select>

    <div v-if="error" role="alert" class="alert alert-error text-sm"><span>{{ error }}</span></div>

    <div class="overflow-x-auto rounded-box border border-base-300">
      <table class="table">
        <thead>
          <tr><th>Chofer</th><th>Vehículo</th><th>Estado</th><th class="text-right">Habilitado</th></tr>
        </thead>
        <tbody>
          <tr v-for="chofer in choferes" :key="chofer.id" class="hover">
            <td class="font-semibold">{{ chofer.nombre }}</td>
            <td>{{ chofer.modelo }} · <span class="font-mono text-sm opacity-70">{{ chofer.patente }}</span></td>
            <td>
              <span class="badge" :class="chofer.disponible ? 'badge-success' : 'badge-ghost'">{{ chofer.disponible ? 'Disponible' : 'Desconectado' }}</span>
            </td>
            <td class="text-right">
              <input
                type="checkbox" class="toggle toggle-primary" :checked="chofer.habilitado" :disabled="cambiando === chofer.id"
                :aria-label="`Habilitar a ${chofer.nombre}`" @change="cambiar(chofer, $event.target.checked)"
              >
            </td>
          </tr>
          <tr v-if="choferes.length === 0">
            <td colspan="4" class="py-8 text-center opacity-60">No hay choferes para mostrar.</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
