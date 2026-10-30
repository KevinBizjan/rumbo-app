<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { proyectar } from '../lib/proyeccion.js';

const props = defineProps({
  puntos: { type: Array, default: () => [] },
  choferes: { type: Array, default: () => [] },
  margen: { type: Object, default: () => ({ arriba: 90, abajo: 90, izquierda: 40, derecha: 40 }) },
  ruta: { type: Boolean, default: true },
});

const contenedor = ref(null);
const ancho = ref(800);
const alto = ref(600);
let observador = null;

onMounted(() => {
  observador = new ResizeObserver(([entrada]) => {
    ancho.value = Math.max(Math.round(entrada.contentRect.width), 1);
    alto.value = Math.max(Math.round(entrada.contentRect.height), 1);
  });
  observador.observe(contenedor.value);
});

onBeforeUnmount(() => observador?.disconnect());

const proyeccion = computed(() => proyectar([...props.puntos, ...props.choferes], { ancho: ancho.value, alto: alto.value, margen: props.margen }));

function ubicar(elemento) {
  const { x, y } = proyeccion.value.aPantalla(elemento);
  return { ...elemento, estilo: { transform: `translate(${x}px, ${y}px)` }, x, y };
}

const marcadores = computed(() => (proyeccion.value ? props.puntos.map(ubicar) : []));
const moviles = computed(() => (proyeccion.value ? props.choferes.map(ubicar) : []));
const origen = computed(() => marcadores.value.find((punto) => punto.tipo === 'origen'));
const destino = computed(() => marcadores.value.find((punto) => punto.tipo === 'destino'));
</script>

<template>
  <div ref="contenedor" class="absolute inset-0 overflow-hidden bg-base-200">
    <svg :viewBox="`0 0 ${ancho} ${alto}`" class="h-full w-full" role="img" aria-label="Mapa en vivo">
      <defs>
        <pattern id="cuadricula" width="56" height="56" patternUnits="userSpaceOnUse">
          <path d="M56 0H0V56" fill="none" stroke="currentColor" stroke-opacity="0.07" stroke-width="1" />
        </pattern>
        <pattern id="manzanas" width="112" height="112" patternUnits="userSpaceOnUse">
          <rect x="10" y="10" width="92" height="92" rx="10" fill="currentColor" fill-opacity="0.035" />
        </pattern>
      </defs>
      <g class="text-base-content">
        <rect width="100%" height="100%" fill="url(#manzanas)" />
        <rect width="100%" height="100%" fill="url(#cuadricula)" />
      </g>

      <line
        v-if="ruta && origen && destino"
        :x1="origen.x" :y1="origen.y" :x2="destino.x" :y2="destino.y"
        class="stroke-secondary" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 9" opacity="0.8"
      />

      <g v-for="punto in marcadores" :key="punto.id" class="marcador-estatico" :style="punto.estilo">
        <template v-if="punto.tipo === 'origen'">
          <circle r="16" class="fill-success" opacity="0.2" />
          <circle r="8" class="fill-success stroke-base-100" stroke-width="3" />
        </template>
        <template v-else>
          <rect x="-9" y="-9" width="18" height="18" rx="3" class="fill-base-content stroke-base-100" stroke-width="3" />
          <rect x="-3" y="-3" width="6" height="6" class="fill-base-100" />
        </template>
        <text y="-22" text-anchor="middle" class="fill-base-content stroke-base-100 text-xs font-semibold" stroke-width="4" paint-order="stroke">{{ punto.etiqueta }}</text>
      </g>

      <g v-for="chofer in moviles" :key="chofer.id" class="marcador-movil" :style="chofer.estilo">
        <circle r="22" class="pulso fill-secondary" opacity="0.25" />
        <circle r="14" class="fill-neutral stroke-base-100" stroke-width="3" />
        <path d="M0 -7 L6 6 L0 3 L-6 6 Z" class="fill-neutral-content" />
        <text y="-24" text-anchor="middle" class="fill-base-content stroke-base-100 text-xs font-semibold" stroke-width="4" paint-order="stroke">{{ chofer.etiqueta }}</text>
      </g>
    </svg>
  </div>
</template>
