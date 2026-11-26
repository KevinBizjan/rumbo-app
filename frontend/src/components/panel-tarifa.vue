<script setup>
import { onMounted, reactive, ref } from 'vue';
import { useSesion } from '../composables/use-sesion.js';
import { mensajeAmable, pedir } from '../lib/api.js';
import { centavosAPesos, kilometrosAMetros, metrosAKilometros, pesosACentavos } from '../lib/dinero.js';

const { token } = useSesion();

const IMPORTES = [
  ['baseCent', 'Bajada de bandera', 'Se cobra siempre al empezar'],
  ['porKmCent', 'Por kilómetro', 'Se suma por cada km recorrido'],
  ['porMinCent', 'Por minuto', 'Se suma por cada minuto de viaje'],
  ['minimaCent', 'Tarifa mínima', 'Ningún viaje cuesta menos que esto'],
];

const formulario = reactive({ baseCent: '', porKmCent: '', porMinCent: '', minimaCent: '', distanciaMax: '' });
const error = ref('');
const guardado = ref(false);
const cargando = ref(false);

function mostrar(tarifa) {
  for (const [nombre] of IMPORTES) formulario[nombre] = centavosAPesos(tarifa[nombre]);
  formulario.distanciaMax = metrosAKilometros(tarifa.distanciaMaxM);
}

async function cargar() {
  try {
    mostrar(await pedir('trips', 'GET', '/admin/tarifa', { token: token.value }));
  } catch (falla) {
    error.value = mensajeAmable(falla);
  }
}

async function guardar() {
  error.value = '';
  guardado.value = false;
  const cuerpo = { distanciaMaxM: kilometrosAMetros(formulario.distanciaMax) };
  for (const [nombre, etiqueta] of IMPORTES) {
    cuerpo[nombre] = pesosACentavos(formulario[nombre]);
    if (cuerpo[nombre] === null) {
      error.value = `${etiqueta}: escribí un importe válido, con hasta dos decimales.`;
      return;
    }
  }
  if (cuerpo.distanciaMaxM === null) {
    error.value = 'Distancia máxima: escribí una cantidad de kilómetros mayor que cero.';
    return;
  }
  cargando.value = true;
  try {
    mostrar(await pedir('trips', 'PUT', '/admin/tarifa', { token: token.value, cuerpo }));
    guardado.value = true;
  } catch (falla) {
    error.value = mensajeAmable(falla);
  } finally {
    cargando.value = false;
  }
}

onMounted(cargar);
</script>

<template>
  <form class="max-w-xl space-y-5" @submit.prevent="guardar">
    <div class="grid gap-4 sm:grid-cols-2">
      <label v-for="[nombre, etiqueta, ayuda] in IMPORTES" :key="nombre" class="form-control">
        <span class="mb-1 text-sm font-semibold">{{ etiqueta }}</span>
        <label class="input input-bordered flex items-center gap-2">
          <span class="opacity-50">$</span>
          <input v-model="formulario[nombre]" inputmode="decimal" required class="grow" :aria-label="etiqueta">
        </label>
        <span class="mt-1 text-xs opacity-60">{{ ayuda }}</span>
      </label>
      <label class="form-control sm:col-span-2">
        <span class="mb-1 text-sm font-semibold">Distancia máxima de un viaje</span>
        <label class="input input-bordered flex items-center gap-2">
          <input v-model="formulario.distanciaMax" inputmode="decimal" required class="grow" aria-label="Distancia máxima">
          <span class="opacity-50">km</span>
        </label>
        <span class="mt-1 text-xs opacity-60">Los viajes más largos se rechazan al estimar.</span>
      </label>
    </div>

    <div v-if="error" role="alert" class="alert alert-error text-sm"><span>{{ error }}</span></div>
    <div v-if="guardado" role="status" class="alert alert-success text-sm"><span>Tarifa guardada. Los viajes nuevos ya usan estos valores.</span></div>

    <button class="btn btn-primary" :disabled="cargando">
      <span v-if="cargando" class="loading loading-spinner loading-sm" />
      Guardar tarifa
    </button>
  </form>
</template>
