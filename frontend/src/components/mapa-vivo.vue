<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { config } from '../config.js';
import { acercarVista, ajustarVista, crearVista, desplazarVista } from '../lib/proyeccion.js';
import { teselasVisibles } from '../lib/teselas.js';

const props = defineProps({
  zonas: { type: Array, default: () => [] },
  enfoque: { type: Object, default: null },
  pines: { type: Array, default: () => [] },
  autos: { type: Array, default: () => [] },
  choferes: { type: Array, default: () => [] },
  margen: { type: Object, default: () => ({ arriba: 90, abajo: 90, izquierda: 40, derecha: 40 }) },
  seguir: { type: Boolean, default: false },
  seleccionable: { type: Boolean, default: false },
  urlTeselas: { type: String, default: () => config.urlTeselas },
});
const emit = defineEmits(['elegir']);

const METROS_POR_GRADO = 111320;
const PASOS_DE_CUADRICULA_M = [100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const PIXELES_MINIMOS_POR_CUADRA = 60;
const UMBRAL_DE_ARRASTRE_PX = 6;
const FACTOR_DE_ZOOM = 1.4;

const contenedor = ref(null);
const ancho = ref(800);
const alto = ref(600);
const vistaManual = ref(null);
const teselasCargadas = ref(new Set());
const teselasFallidas = ref(new Set());
let observador = null;
let gesto = null;

onMounted(() => {
  observador = new ResizeObserver(([entrada]) => {
    ancho.value = Math.max(Math.round(entrada.contentRect.width), 1);
    alto.value = Math.max(Math.round(entrada.contentRect.height), 1);
  });
  observador.observe(contenedor.value);
});

onBeforeUnmount(() => observador?.disconnect());

watch(() => props.seguir, () => { vistaManual.value = null; });

function limitesDeZona({ centro, radioM }) {
  const dLat = radioM / METROS_POR_GRADO;
  const dLng = radioM / (METROS_POR_GRADO * Math.cos((centro.lat * Math.PI) / 180));
  return [
    { lat: centro.lat + dLat, lng: centro.lng }, { lat: centro.lat - dLat, lng: centro.lng },
    { lat: centro.lat, lng: centro.lng + dLng }, { lat: centro.lat, lng: centro.lng - dLng },
  ];
}

const puntosDeAjuste = computed(() => {
  if (props.seguir) return [...props.pines, ...props.choferes];
  if (props.enfoque) return limitesDeZona(props.enfoque);
  const limites = props.zonas.flatMap(limitesDeZona);
  return limites.length > 0 ? limites : props.pines;
});

const ajuste = computed(() => ajustarVista(puntosDeAjuste.value, { ancho: ancho.value, alto: alto.value, margen: props.margen }));

const vista = computed(() => {
  const base = vistaManual.value ?? ajuste.value;
  return base ? crearVista({ ...base, ancho: ancho.value, alto: alto.value }) : null;
});

const proyectar = (elementos) => (vista.value ? elementos.map((elemento) => ({ ...elemento, ...vista.value.aPantalla(elemento) })) : []);

const zonasEnPantalla = computed(() => (vista.value
  ? props.zonas.map((zona) => ({ ...zona, ...vista.value.aPantalla(zona.centro), r: vista.value.metrosAPantalla(zona.radioM) }))
  : []));
const pinesEnPantalla = computed(() => proyectar(props.pines));
const autosEnPantalla = computed(() => proyectar(props.autos));
const choferesEnPantalla = computed(() => proyectar(props.choferes).map((chofer) => ({ ...chofer, estilo: { transform: `translate(${chofer.x}px, ${chofer.y}px)` } })));
const origen = computed(() => pinesEnPantalla.value.find((pin) => pin.tipo === 'origen'));
const destino = computed(() => pinesEnPantalla.value.find((pin) => pin.tipo === 'destino'));

const cuadricula = computed(() => {
  if (!vista.value) return null;
  const { metrosPorPixel } = vista.value;
  const pasoM = PASOS_DE_CUADRICULA_M.find((metros) => metros / metrosPorPixel >= PIXELES_MINIMOS_POR_CUADRA) ?? PASOS_DE_CUADRICULA_M.at(-1);
  const lado = pasoM / metrosPorPixel;
  const referencia = vista.value.aPantalla(props.zonas[0]?.centro ?? vista.value.centro);
  return { lado, x: ((referencia.x % lado) + lado) % lado, y: ((referencia.y % lado) + lado) % lado, etiqueta: pasoM >= 1000 ? `${pasoM / 1000} km` : `${pasoM} m` };
});

const teselas = computed(() => (vista.value
  ? teselasVisibles(vista.value, props.urlTeselas).filter((tesela) => !teselasFallidas.value.has(tesela.clave))
  : []));
const hayMapaBase = computed(() => teselasCargadas.value.size > 0);

function teselaCargada(clave) {
  teselasCargadas.value = new Set(teselasCargadas.value).add(clave);
}

function teselaFallida(clave) {
  teselasFallidas.value = new Set(teselasFallidas.value).add(clave);
}

const interactivo = computed(() => !props.seguir && vista.value !== null);

function coordenadasEn(evento) {
  const caja = evento.currentTarget.getBoundingClientRect();
  return { x: evento.clientX - caja.left, y: evento.clientY - caja.top };
}

function alPresionar(evento) {
  if (!interactivo.value) return;
  gesto = { x: evento.clientX, y: evento.clientY, vista: vista.value, movido: false };
  evento.currentTarget.setPointerCapture(evento.pointerId);
}

function alMover(evento) {
  if (!gesto) return;
  const dx = evento.clientX - gesto.x;
  const dy = evento.clientY - gesto.y;
  if (!gesto.movido && Math.hypot(dx, dy) < UMBRAL_DE_ARRASTRE_PX) return;
  gesto.movido = true;
  vistaManual.value = desplazarVista(gesto.vista, dx, dy);
}

function alSoltar(evento) {
  if (gesto && !gesto.movido && props.seleccionable) emit('elegir', gesto.vista.aGeo(coordenadasEn(evento)));
  gesto = null;
}

function alRodar(evento) {
  if (!interactivo.value) return;
  const factor = evento.deltaY < 0 ? FACTOR_DE_ZOOM : 1 / FACTOR_DE_ZOOM;
  vistaManual.value = acercarVista(vista.value, factor, coordenadasEn(evento));
}

function zoom(factor) {
  vistaManual.value = acercarVista(vista.value, factor, { x: ancho.value / 2, y: alto.value / 2 });
}
</script>

<template>
  <div ref="contenedor" class="absolute inset-0 overflow-hidden bg-base-200">
    <div v-if="teselas.length > 0" class="teselas pointer-events-none absolute inset-0" aria-hidden="true">
      <img
        v-for="tesela in teselas" :key="tesela.clave" :src="tesela.url" alt="" draggable="false" referrerpolicy="origin"
        class="absolute max-w-none select-none"
        :style="{ left: `${tesela.x}px`, top: `${tesela.y}px`, width: `${tesela.ancho}px`, height: `${tesela.alto}px` }"
        @load="teselaCargada(tesela.clave)" @error="teselaFallida(tesela.clave)"
      >
    </div>
    <svg
      :viewBox="`0 0 ${ancho} ${alto}`" class="relative h-full w-full select-none" :class="seleccionable && interactivo ? 'cursor-crosshair' : ''"
      style="touch-action: none" role="img" aria-label="Mapa en vivo"
      @pointerdown="alPresionar" @pointermove="alMover" @pointerup="alSoltar" @pointercancel="gesto = null" @wheel.prevent="alRodar"
    >
      <defs v-if="cuadricula && !hayMapaBase">
        <pattern id="cuadricula" :width="cuadricula.lado" :height="cuadricula.lado" patternUnits="userSpaceOnUse" :x="cuadricula.x" :y="cuadricula.y">
          <rect :width="cuadricula.lado" :height="cuadricula.lado" fill="currentColor" fill-opacity="0.025" />
          <path :d="`M${cuadricula.lado} 0H0V${cuadricula.lado}`" fill="none" stroke="currentColor" stroke-opacity="0.13" stroke-width="1" />
        </pattern>
      </defs>
      <rect v-if="cuadricula && !hayMapaBase" width="100%" height="100%" fill="url(#cuadricula)" class="text-base-content" />

      <g v-for="zona in zonasEnPantalla" :key="zona.id">
        <circle :cx="zona.x" :cy="zona.y" :r="zona.r" class="fill-secondary/10 stroke-secondary" stroke-width="2" stroke-dasharray="8 6" />
        <text :x="zona.x" :y="zona.y - zona.r + 22" text-anchor="middle" class="fill-secondary stroke-base-100 text-xs font-bold uppercase tracking-widest" stroke-width="4" paint-order="stroke">{{ zona.nombre }}</text>
      </g>

      <line
        v-if="origen && destino"
        :x1="origen.x" :y1="origen.y" :x2="destino.x" :y2="destino.y"
        class="stroke-secondary" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 9" opacity="0.85"
      />

      <g v-for="(auto, indice) in autosEnPantalla" :key="`auto-${indice}`" class="auto-cercano" :transform="`translate(${auto.x} ${auto.y})`">
        <circle r="24" class="fill-secondary" opacity="0.22" />
        <rect x="-11" y="-17" width="22" height="34" rx="8" class="fill-base-content stroke-base-100" stroke-width="2.5" />
        <rect x="-7" y="-8" width="14" height="10" rx="3" class="fill-base-100" opacity="0.9" />
        <rect x="-7" y="6" width="14" height="4" rx="2" class="fill-base-100" opacity="0.6" />
      </g>

      <g v-for="pin in pinesEnPantalla" :key="pin.id" class="marcador-estatico" :style="{ transform: `translate(${pin.x}px, ${pin.y}px)` }">
        <template v-if="pin.tipo === 'origen'">
          <circle r="17" class="fill-success" opacity="0.22" />
          <circle r="8" class="fill-success stroke-base-100" stroke-width="3" />
        </template>
        <template v-else>
          <rect x="-10" y="-10" width="20" height="20" rx="4" class="fill-base-content stroke-base-100" stroke-width="3" />
          <rect x="-3.5" y="-3.5" width="7" height="7" class="fill-base-100" />
        </template>
        <text y="-24" text-anchor="middle" class="fill-base-content stroke-base-100 text-xs font-semibold" stroke-width="4" paint-order="stroke">{{ pin.etiqueta }}</text>
      </g>

      <g v-for="chofer in choferesEnPantalla" :key="chofer.id" class="marcador-movil" :style="chofer.estilo">
        <circle r="24" class="pulso fill-secondary" opacity="0.25" />
        <circle r="15" class="fill-neutral stroke-base-100" stroke-width="3" />
        <path d="M0 -8 L7 7 L0 3.5 L-7 7 Z" class="fill-neutral-content" />
        <text y="42" text-anchor="middle" class="fill-base-content stroke-base-100 text-xs font-semibold" stroke-width="4" paint-order="stroke">{{ chofer.etiqueta }}</text>
      </g>
    </svg>

    <div v-if="interactivo" class="absolute right-3 top-20 z-10 flex flex-col gap-2">
      <button class="btn btn-circle btn-sm border-0 bg-base-100 shadow-lg" aria-label="Acercar" @click="zoom(FACTOR_DE_ZOOM)">
        <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
      </button>
      <button class="btn btn-circle btn-sm border-0 bg-base-100 shadow-lg" aria-label="Alejar" @click="zoom(1 / FACTOR_DE_ZOOM)">
        <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14" /></svg>
      </button>
      <button v-if="vistaManual" class="btn btn-circle btn-sm border-0 bg-base-100 shadow-lg" aria-label="Recentrar el mapa" @click="vistaManual = null">
        <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="3.5" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
      </button>
    </div>

    <div v-if="cuadricula && !hayMapaBase" class="pointer-events-none absolute left-4 top-20 rounded-full bg-base-100/80 px-3 py-1 text-xs font-medium opacity-80 backdrop-blur">
      Cuadrícula: {{ cuadricula.etiqueta }}
    </div>
    <a
      v-if="hayMapaBase" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer"
      class="absolute bottom-1 right-2 z-10 rounded bg-base-100/80 px-2 py-0.5 text-[10px] opacity-80 backdrop-blur hover:opacity-100"
    >© colaboradores de OpenStreetMap</a>
  </div>
</template>
