<script setup>
import { computed } from 'vue';

const props = defineProps({ nombre: { type: String, required: true }, estado: { type: String, required: true }, ms: { type: Number, default: null } });

const ETIQUETA = { sano: 'Listo', degradado: 'Sin base lista', caido: 'Caído' };
const CLASE = { sano: 'badge-success', degradado: 'badge-warning', caido: 'badge-error' };
const claseDelPunto = computed(() => ({ sano: 'bg-success', degradado: 'bg-warning', caido: 'bg-error' })[props.estado]);
</script>

<template>
  <div class="rounded-box border border-base-300 bg-base-100 p-4 shadow-sm">
    <div class="flex items-center justify-between gap-2">
      <span class="flex items-center gap-2 font-bold">
        <span class="inline-block h-2.5 w-2.5 rounded-full" :class="[claseDelPunto, estado === 'caido' ? '' : 'animate-pulse']" />
        {{ nombre }}
      </span>
      <span class="badge" :class="CLASE[estado]">{{ ETIQUETA[estado] }}</span>
    </div>
    <p class="mt-2 text-sm opacity-60">{{ ms === null ? 'Sin respuesta' : `${ms} ms` }}</p>
  </div>
</template>
