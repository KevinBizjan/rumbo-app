<script setup>
import { ref } from 'vue';
import { LUGARES, OTRO_PUNTO, puntoDelLugar } from '../lib/lugares.js';

const props = defineProps({
  etiqueta: { type: String, required: true },
  lugarInicial: { type: String, default: 'centro' },
});
const modelo = defineModel({ type: Object, required: true });
const lugar = ref(props.lugarInicial);

function elegir() {
  if (lugar.value !== OTRO_PUNTO) modelo.value = puntoDelLugar(lugar.value);
}

function escribir(campo, valor) {
  modelo.value = { ...modelo.value, [campo]: Number(valor) };
}
</script>

<template>
  <label class="form-control w-full">
    <span class="mb-1 text-xs font-medium uppercase tracking-wide opacity-60">{{ etiqueta }}</span>
    <select v-model="lugar" class="select select-bordered w-full" @change="elegir">
      <option v-for="opcion in LUGARES" :key="opcion.id" :value="opcion.id">{{ opcion.nombre }}</option>
      <option :value="OTRO_PUNTO">Otro punto (escribir coordenadas)</option>
    </select>
    <span v-if="lugar === OTRO_PUNTO" class="mt-2 grid grid-cols-2 gap-2">
      <input
        type="number" step="any" class="input input-bordered input-sm" aria-label="Latitud"
        :value="modelo.lat" @input="escribir('lat', $event.target.value)"
      >
      <input
        type="number" step="any" class="input input-bordered input-sm" aria-label="Longitud"
        :value="modelo.lng" @input="escribir('lng', $event.target.value)"
      >
    </span>
  </label>
</template>
