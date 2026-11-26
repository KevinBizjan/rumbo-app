<script setup>
import { computed } from 'vue';
import { ETIQUETA_ESTADO } from '../lib/formato.js';

const props = defineProps({ estado: { type: String, required: true } });

const CLASE_POR_ESTADO = {
  programado: 'badge-info',
  solicitado: 'badge-warning',
  asignado: 'badge-success',
  chofer_en_camino: 'badge-warning',
  en_curso: 'badge-secondary',
  finalizado: 'badge-success',
  cancelado_pasajero: 'badge-error',
  cancelado_chofer: 'badge-error',
  cancelado_operador: 'badge-error',
  sin_choferes_disponibles: 'badge-error',
};

const clase = computed(() => CLASE_POR_ESTADO[props.estado] ?? 'badge-ghost');
</script>

<template>
  <span class="badge badge-lg gap-1 font-medium" :class="clase">{{ ETIQUETA_ESTADO[estado] ?? estado }}</span>
</template>
