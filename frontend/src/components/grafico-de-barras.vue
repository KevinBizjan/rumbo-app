<script setup>
import { computed } from 'vue';

const props = defineProps({ grupos: { type: Array, required: true } });

const ANCHO = 720;
const ALTO = 240;
const BASE_Y = 200;
const ALTO_MAXIMO = 150;
const ANCHO_BARRA = 28;
const SEPARACION_DE_BARRAS = 4;
const SEPARACION_DE_GRUPOS = 40;

const maximo = computed(() => Math.max(...props.grupos.flatMap((grupo) => grupo.valores), 1));
const anchoDeGrupo = computed(() => (props.grupos[0]?.valores.length ?? 0) * (ANCHO_BARRA + SEPARACION_DE_BARRAS) + SEPARACION_DE_GRUPOS);

const barras = computed(() => props.grupos.flatMap((grupo, indiceDeGrupo) => grupo.valores.map((valor, indice) => {
  const alto = (valor / maximo.value) * ALTO_MAXIMO;
  return {
    clave: `${indiceDeGrupo}-${indice}`,
    x: 40 + indiceDeGrupo * anchoDeGrupo.value + indice * (ANCHO_BARRA + SEPARACION_DE_BARRAS),
    y: BASE_Y - alto,
    alto,
    clase: grupo.clase,
    texto: String(Math.round(valor * 10) / 10),
  };
})));

const etiquetas = computed(() => props.grupos.map((grupo, indice) => ({ clave: grupo.etiqueta, x: 40 + indice * anchoDeGrupo.value, texto: grupo.etiqueta })));
</script>

<template>
  <svg :viewBox="`0 0 ${ANCHO} ${ALTO}`" class="w-full max-w-3xl" role="img" aria-label="Gráfico de barras">
    <line x1="20" :x2="ANCHO - 20" :y1="BASE_Y" :y2="BASE_Y" class="stroke-base-300" stroke-width="2" />
    <g v-for="barra in barras" :key="barra.clave">
      <rect :x="barra.x" :y="barra.y" :width="ANCHO_BARRA" :height="barra.alto" rx="4" :class="barra.clase" />
      <text :x="barra.x + ANCHO_BARRA / 2" :y="barra.y - 5" text-anchor="middle" class="fill-base-content text-xs font-semibold">{{ barra.texto }}</text>
    </g>
    <text v-for="etiqueta in etiquetas" :key="etiqueta.clave" :x="etiqueta.x" :y="BASE_Y + 20" class="fill-base-content text-xs font-medium opacity-70">{{ etiqueta.texto }}</text>
  </svg>
</template>
