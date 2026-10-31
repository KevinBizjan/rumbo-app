<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import InsigniaEstado from '../components/insignia-estado.vue';
import MapaVivo from '../components/mapa-vivo.vue';
import { useAhora } from '../composables/use-ahora.js';
import { usePantallaAncha } from '../composables/use-pantalla-ancha.js';
import { useSesion } from '../composables/use-sesion.js';
import { useZonas } from '../composables/use-zonas.js';
import { mensajeAmable, nuevaClave, pedir } from '../lib/api.js';
import { cortarId, ETIQUETA_ESTADO, fechaLarga, hace, precio } from '../lib/formato.js';

const { token } = useSesion();
const { zonas, cargar: cargarZonas } = useZonas(token);
const ahora = useAhora(1000);
const ancha = usePantallaAncha();

const ESTADOS_NO_TERMINALES = ['programado', 'solicitado', 'asignado', 'chofer_en_camino', 'en_curso'];
const REFRESCO_MS = 3000;
const RADIO_DE_ENCUADRE_M = 6000;

const viajes = ref([]);
const filtro = ref('');
const seleccionadoId = ref(null);
const motivo = ref('');
const error = ref('');
const aviso = ref('');
const cargando = ref(false);
const hoja = ref(null);
const altoHoja = ref(380);
let temporizador = null;
let observador = null;

const seleccionado = computed(() => viajes.value.find((viaje) => viaje.id === seleccionadoId.value) ?? null);
const enfoque = computed(() => (zonas.value.length > 0 ? { centro: zonas.value[0].centro, radioM: RADIO_DE_ENCUADRE_M } : null));
const cantidad = (estado) => viajes.value.filter((viaje) => viaje.estado === estado).length;
const enMarcha = computed(() => cantidad('asignado') + cantidad('chofer_en_camino') + cantidad('en_curso'));

const choferes = computed(() => viajes.value
  .filter((viaje) => viaje.chofer?.posicion)
  .map((viaje) => ({ id: viaje.chofer.id, etiqueta: viaje.chofer.nombre, ...viaje.chofer.posicion })));

const pines = computed(() => (seleccionado.value
  ? [
    { id: 'origen', tipo: 'origen', etiqueta: 'Origen', ...seleccionado.value.origen },
    { id: 'destino', tipo: 'destino', etiqueta: 'Destino', ...seleccionado.value.destino },
  ]
  : []));

const margen = computed(() => (ancha.value
  ? { arriba: 110, abajo: 80, izquierda: 520, derecha: 80 }
  : { arriba: 110, abajo: altoHoja.value + 36, izquierda: 50, derecha: 50 }));

async function refrescar() {
  const consulta = filtro.value === '' ? '' : `?estado=${filtro.value}`;
  try {
    const respuesta = await pedir('trips', 'GET', `/operador/viajes${consulta}`, { token: token.value });
    viajes.value = respuesta.items;
    error.value = '';
  } catch (falla) {
    error.value = mensajeAmable(falla);
  }
}

function elegir(viaje) {
  seleccionadoId.value = seleccionadoId.value === viaje.id ? null : viaje.id;
  motivo.value = '';
  aviso.value = '';
}

async function cancelar() {
  cargando.value = true;
  error.value = '';
  try {
    await pedir('trips', 'POST', `/viajes/${seleccionado.value.id}/cancelar`, {
      token: token.value, cuerpo: { motivo: motivo.value.trim() }, clave: nuevaClave(),
    });
    aviso.value = `Viaje ${cortarId(seleccionado.value.id)} cancelado.`;
    seleccionadoId.value = null;
    motivo.value = '';
    await refrescar();
  } catch (falla) {
    error.value = mensajeAmable(falla);
  } finally {
    cargando.value = false;
  }
}

const cuando = (viaje) => (viaje.programadoPara ? `Para el ${fechaLarga(viaje.programadoPara)}` : hace(viaje.creadoEn, ahora.value));

onMounted(async () => {
  observador = new ResizeObserver(([entrada]) => { altoHoja.value = entrada.target.offsetHeight; });
  observador.observe(hoja.value);
  await Promise.all([cargarZonas(), refrescar()]);
  temporizador = setInterval(refrescar, REFRESCO_MS);
});

onBeforeUnmount(() => {
  clearInterval(temporizador);
  observador?.disconnect();
});
</script>

<template>
  <div class="relative h-full overflow-hidden">
    <MapaVivo :zonas="zonas" :enfoque="enfoque" :pines="pines" :choferes="choferes" :margen="margen" />

    <section ref="hoja" class="hoja hoja-lista" aria-live="polite">
      <div class="hoja-asa" />

      <div class="space-y-4">
        <div>
          <h1 class="text-2xl font-extrabold tracking-tight">Centro de control</h1>
          <p class="text-sm opacity-60">Viajes abiertos y choferes en vivo. Se actualiza cada 3 segundos.</p>
        </div>

        <div class="stats w-full overflow-hidden bg-base-200">
          <div class="stat px-3 py-2">
            <div class="stat-title text-xs">En marcha</div>
            <div class="stat-value text-2xl">{{ enMarcha }}</div>
          </div>
          <div class="stat px-3 py-2">
            <div class="stat-title text-xs">Buscando</div>
            <div class="stat-value text-2xl">{{ cantidad('solicitado') }}</div>
          </div>
          <div class="stat px-3 py-2">
            <div class="stat-title text-xs">Agendados</div>
            <div class="stat-value text-2xl">{{ cantidad('programado') }}</div>
          </div>
        </div>

        <select v-model="filtro" class="select select-bordered w-full" aria-label="Filtrar por estado" @change="refrescar">
          <option value="">Todos los estados</option>
          <option v-for="estado in ESTADOS_NO_TERMINALES" :key="estado" :value="estado">{{ ETIQUETA_ESTADO[estado] }}</option>
        </select>

        <div v-if="error" role="alert" class="alert alert-error text-sm"><span>{{ error }}</span></div>
        <div v-if="aviso" role="status" class="alert alert-success text-sm"><span>{{ aviso }}</span></div>

        <p v-if="viajes.length === 0" class="rounded-box bg-base-200 p-4 text-sm opacity-70">No hay viajes abiertos ahora.</p>

        <ul v-else class="space-y-2">
          <li v-for="viaje in viajes" :key="viaje.id">
            <button
              class="w-full rounded-box border-2 p-3 text-left transition"
              :class="viaje.id === seleccionadoId ? 'border-primary bg-base-100 shadow-md' : 'border-transparent bg-base-200 hover:bg-base-300'"
              @click="elegir(viaje)"
            >
              <span class="flex items-center justify-between gap-2">
                <InsigniaEstado :estado="viaje.estado" />
                <span class="text-sm font-bold">{{ precio(viaje.precioEstimadoCent) }}</span>
              </span>
              <span class="mt-2 flex items-center justify-between gap-2 text-sm">
                <span class="font-medium">{{ viaje.chofer ? `${viaje.chofer.nombre} · ${viaje.chofer.modelo}` : 'Sin chofer asignado' }}</span>
                <span class="opacity-60">{{ cuando(viaje) }}</span>
              </span>
              <span class="mt-1 block text-xs opacity-50">Viaje {{ cortarId(viaje.id) }}</span>
            </button>

            <div v-if="viaje.id === seleccionadoId" class="mt-2 space-y-2 rounded-box bg-base-200 p-3">
              <input v-model="motivo" maxlength="500" placeholder="Motivo de la cancelación (obligatorio)" class="input input-bordered input-sm w-full">
              <button class="btn btn-outline btn-error btn-sm btn-block" :disabled="cargando || motivo.trim() === ''" @click="cancelar">Cancelar este viaje</button>
            </div>
          </li>
        </ul>
      </div>
    </section>
  </div>
</template>
