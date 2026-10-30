<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import InsigniaEstado from '../components/insignia-estado.vue';
import MapaVivo from '../components/mapa-vivo.vue';
import SelectorDePunto from '../components/selector-de-punto.vue';
import { useSesion } from '../composables/use-sesion.js';
import { usePantallaAncha } from '../composables/use-pantalla-ancha.js';
import { useViajePasajero } from '../composables/use-viaje-pasajero.js';
import { cortarId, distancia, duracion, ETIQUETA_ESTADO, hora, precio } from '../lib/formato.js';
import { puntoDelLugar } from '../lib/lugares.js';

const { token } = useSesion();
const { viaje, linea, chofer, conexion, estimacion, cargando, error, activo, posicionDelChofer, estimar, pedirViaje, cancelar, descartar, cargarActivo } = useViajePasajero(token);
const ancha = usePantallaAncha();

const origen = ref(puntoDelLugar('centro'));
const destino = ref(puntoDelLugar('sudeste'));
const motivo = ref('');
const hoja = ref(null);
const altoHoja = ref(380);
let observador = null;
const ETIQUETA_CONEXION = { conectada: 'En vivo', reconectando: 'Reconectando', cerrada: 'Sin conexión en vivo' };

const puntos = computed(() => {
  const desde = viaje.value?.origen ?? origen.value;
  const hasta = viaje.value?.destino ?? destino.value;
  return [
    { id: 'origen', tipo: 'origen', etiqueta: 'Origen', ...desde },
    { id: 'destino', tipo: 'destino', etiqueta: 'Destino', ...hasta },
  ];
});

const choferes = computed(() => (posicionDelChofer.value && chofer.value
  ? [{ id: chofer.value.id, etiqueta: chofer.value.nombre, ...posicionDelChofer.value }]
  : []));

const margen = computed(() => (ancha.value
  ? { arriba: 110, abajo: 70, izquierda: 520, derecha: 70 }
  : { arriba: 110, abajo: altoHoja.value + 36, izquierda: 50, derecha: 50 }));

const trayecto = computed(() => ({ origen: origen.value, destino: destino.value }));
const sinChoferes = computed(() => viaje.value?.estado === 'sin_choferes_disponibles');

onMounted(() => {
  observador = new ResizeObserver(([entrada]) => { altoHoja.value = entrada.target.offsetHeight; });
  observador.observe(hoja.value);
  cargarActivo();
});

onBeforeUnmount(() => observador?.disconnect());

function otroViaje() {
  motivo.value = '';
  descartar();
}
</script>

<template>
  <div class="relative h-full overflow-hidden">
    <MapaVivo :puntos="puntos" :choferes="choferes" :margen="margen" />

    <section ref="hoja" class="hoja" aria-live="polite">
      <div class="hoja-asa" />

      <div v-if="!viaje" class="space-y-4">
        <h1 class="text-2xl font-extrabold tracking-tight">¿A dónde vamos?</h1>
        <SelectorDePunto v-model="origen" etiqueta="Origen" lugar-inicial="centro" />
        <SelectorDePunto v-model="destino" etiqueta="Destino" lugar-inicial="sudeste" />

        <div v-if="estimacion" class="stats w-full bg-base-200">
          <div class="stat px-4 py-2">
            <div class="stat-title text-xs">Distancia</div>
            <div class="stat-value text-lg">{{ distancia(estimacion.distanciaM) }}</div>
          </div>
          <div class="stat px-4 py-2">
            <div class="stat-title text-xs">Tiempo</div>
            <div class="stat-value text-lg">{{ duracion(estimacion.duracionS) }}</div>
          </div>
          <div class="stat px-4 py-2">
            <div class="stat-title text-xs">Precio</div>
            <div class="stat-value text-lg">{{ precio(estimacion.precioEstimadoCent) }}</div>
          </div>
        </div>

        <div v-if="error" role="alert" class="alert alert-error text-sm"><span>{{ error }}</span></div>

        <div class="grid grid-cols-2 gap-3">
          <button class="btn btn-outline" :disabled="cargando" @click="estimar(trayecto)">Estimar</button>
          <button class="btn btn-primary" :disabled="cargando" @click="pedirViaje(trayecto)">
            <span v-if="cargando" class="loading loading-spinner loading-sm" />
            Pedir ahora
          </button>
        </div>
      </div>

      <div v-else class="space-y-4">
        <div class="flex items-center justify-between gap-3">
          <InsigniaEstado :estado="viaje.estado" />
          <span class="text-sm opacity-60">Viaje {{ cortarId(viaje.id) }}</span>
        </div>

        <div class="flex items-end justify-between">
          <div>
            <div class="text-xs uppercase tracking-wide opacity-60">{{ viaje.precioFinalCent !== null ? 'Precio final' : 'Precio estimado' }}</div>
            <div class="text-3xl font-extrabold tracking-tight">{{ precio(viaje.precioFinalCent ?? viaje.precioEstimadoCent) }}</div>
          </div>
          <div v-if="conexion && activo" class="flex items-center gap-2 text-xs font-medium opacity-70">
            <span class="inline-block h-2 w-2 rounded-full" :class="conexion === 'conectada' ? 'bg-success' : 'bg-warning'" />
            {{ ETIQUETA_CONEXION[conexion] }}
          </div>
        </div>

        <div v-if="chofer" class="flex items-center gap-3 rounded-box bg-base-200 p-3">
          <span class="grid h-12 w-12 place-items-center rounded-full bg-neutral text-lg font-bold text-neutral-content">{{ chofer.nombre.slice(0, 1) }}</span>
          <div>
            <div class="font-semibold">{{ chofer.nombre }}</div>
            <div class="text-sm opacity-70">{{ chofer.modelo }} · {{ chofer.patente }}</div>
          </div>
        </div>

        <p v-if="sinChoferes" class="rounded-box bg-error/10 p-3 text-sm text-error">
          Ningún chofer disponible, cercano y con ubicación reciente aceptó el viaje.
        </p>

        <ul class="space-y-1 border-l-2 border-secondary pl-3 text-sm">
          <li v-for="paso in linea" :key="paso.instante.getTime() + paso.estado">
            <span class="font-mono opacity-60">{{ hora(paso.instante) }}</span> {{ ETIQUETA_ESTADO[paso.estado] ?? paso.estado }}
          </li>
        </ul>

        <div v-if="error" role="alert" class="alert alert-error text-sm"><span>{{ error }}</span></div>

        <template v-if="activo">
          <input v-model="motivo" type="text" maxlength="500" placeholder="Motivo de la cancelación (opcional)" class="input input-bordered w-full">
          <button class="btn btn-outline btn-error btn-block" :disabled="cargando" @click="cancelar(motivo)">Cancelar viaje</button>
        </template>
        <button v-else class="btn btn-primary btn-block" @click="otroViaje">Pedir otro viaje</button>
      </div>
    </section>
  </div>
</template>
