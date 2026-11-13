<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import CampoDeUbicacion from '../components/campo-de-ubicacion.vue';
import ComprobanteDeViaje from '../components/comprobante-de-viaje.vue';
import InsigniaEstado from '../components/insignia-estado.vue';
import MapaVivo from '../components/mapa-vivo.vue';
import { useChoferesCercanos } from '../composables/use-choferes-cercanos.js';
import { usePantallaAncha } from '../composables/use-pantalla-ancha.js';
import { useSesion } from '../composables/use-sesion.js';
import { useViajePasajero } from '../composables/use-viaje-pasajero.js';
import { useZonas } from '../composables/use-zonas.js';
import { cortarId, distancia, duracion, ETIQUETA_ESTADO, fechaLarga, hora, precio } from '../lib/formato.js';
import { dentroDeZona, distanciaAlMasCercano, distanciaEnMetros } from '../lib/geo.js';

const { token } = useSesion();
const {
  viaje, linea, chofer, conexion, estimacion, estimando, errorDeEstimacion, cargando, error, activo, posicionDelChofer,
  estimar, limpiarEstimacion, pedirViaje, agendarViaje, cancelar, descartar, cargarActivo,
} = useViajePasajero(token);
const { zonas, cargar: cargarZonas } = useZonas(token);
const ancha = usePantallaAncha();

const ESPERA_ESTIMACION_MS = 400;
const RADIO_DE_ENCUADRE_M = 4000;
const DISTANCIA_AL_CENTRO_M = 100;
const VIGILANCIA_MS = 8000;
const MINUTOS_POR_HORA = 60;
const ETIQUETA_CONEXION = { conectada: 'En vivo', reconectando: 'Reconectando', cerrada: 'Sin conexión en vivo' };

const origen = ref(null);
const destino = ref(null);
const campoActivo = ref('destino');
const avisoDeUbicacion = ref('');
const motivo = ref('');
const modo = ref('ahora');
const programadoPara = ref('');
const agendado = ref('');
const hoja = ref(null);
const altoHoja = ref(380);
let observador = null;
let esperaDeEstimacion = null;
let vigilancia = null;

const sinViaje = computed(() => viaje.value === null);
const finalizado = computed(() => viaje.value?.estado === 'finalizado');
const enfoque = computed(() => (zonas.value.length > 0 ? { centro: zonas.value[0].centro, radioM: RADIO_DE_ENCUADRE_M } : null));
const { autos, cargado: autosCargados, iniciar: iniciarCercanos } = useChoferesCercanos({ token, origen, activa: sinViaje });

const origenEnZona = computed(() => origen.value === null || zonas.value.length === 0 || dentroDeZona(zonas.value, origen.value));
const errorDeOrigen = computed(() => (origenEnZona.value ? '' : 'Ese punto está fuera de la zona de servicio.'));
const trayecto = computed(() => ({ origen: origen.value, destino: destino.value }));
const sinChoferes = computed(() => viaje.value?.estado === 'sin_choferes_disponibles');
const hayChoferes = computed(() => autos.value.length > 0);
const masCercano = computed(() => (origen.value ? distanciaAlMasCercano(origen.value, autos.value) : null));
const puedeAgendar = computed(() => Boolean(estimacion.value) && !estimando.value && !cargando.value && origenEnZona.value && programadoPara.value !== '');
const puedePedir = computed(() => Boolean(estimacion.value) && !estimando.value && !cargando.value && origenEnZona.value && hayChoferes.value);

const pines = computed(() => {
  const desde = viaje.value?.origen ?? origen.value;
  const hasta = viaje.value?.destino ?? destino.value;
  return [
    desde && { id: 'origen', tipo: 'origen', etiqueta: 'Origen', ...desde },
    hasta && { id: 'destino', tipo: 'destino', etiqueta: 'Destino', ...hasta },
  ].filter(Boolean);
});

const choferes = computed(() => (posicionDelChofer.value && chofer.value
  ? [{ id: chofer.value.id, etiqueta: chofer.value.nombre, ...posicionDelChofer.value }]
  : []));

const margen = computed(() => (ancha.value
  ? { arriba: 110, abajo: 80, izquierda: 520, derecha: 80 }
  : { arriba: 110, abajo: altoHoja.value + 36, izquierda: 50, derecha: 50 }));

function etiquetaDe(punto) {
  if (!punto) return '';
  const zona = zonas.value.find((candidata) => distanciaEnMetros(candidata.centro, punto) < DISTANCIA_AL_CENTRO_M);
  return zona ? `Centro de ${zona.nombre}` : 'Punto elegido en el mapa';
}

function elegir(punto) {
  avisoDeUbicacion.value = '';
  if (campoActivo.value === 'origen') {
    origen.value = punto;
    if (!destino.value) campoActivo.value = 'destino';
  } else {
    destino.value = punto;
  }
}

function quitarDestino() {
  destino.value = null;
  campoActivo.value = 'destino';
}

function usarMiUbicacion() {
  avisoDeUbicacion.value = '';
  if (!navigator.geolocation) {
    avisoDeUbicacion.value = 'Tu navegador no permite obtener la ubicación. Elegí el origen en el mapa.';
    return;
  }
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => { elegir({ lat: coords.latitude, lng: coords.longitude }); },
    () => { avisoDeUbicacion.value = 'No pudimos obtener tu ubicación. Elegí el origen en el mapa.'; },
    { timeout: 8000 },
  );
}

function aFormatoLocal(fecha) {
  const desplazada = new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60_000);
  return desplazada.toISOString().slice(0, 16);
}

function programarEn(minutos) {
  programadoPara.value = aFormatoLocal(new Date(Date.now() + minutos * 60_000));
}

function programarManiana() {
  const manana = new Date();
  manana.setDate(manana.getDate() + 1);
  manana.setHours(9, 0, 0, 0);
  programadoPara.value = aFormatoLocal(manana);
}

async function agendar() {
  const creado = await agendarViaje(trayecto.value, new Date(programadoPara.value).toISOString());
  if (!creado) return;
  agendado.value = `Viaje agendado (${fechaLarga(creado.programadoPara)}). Te avisamos cuando empecemos a buscar chofer.`;
  destino.value = null;
  campoActivo.value = 'destino';
  programadoPara.value = '';
  modo.value = 'ahora';
}

function otroViaje() {
  motivo.value = '';
  descartar();
}

watch([origen, destino, origenEnZona], () => {
  clearTimeout(esperaDeEstimacion);
  limpiarEstimacion();
  if (!origen.value || !destino.value || !origenEnZona.value) return;
  esperaDeEstimacion = setTimeout(() => estimar(trayecto.value), ESPERA_ESTIMACION_MS);
});

onMounted(async () => {
  observador = new ResizeObserver(([entrada]) => { altoHoja.value = entrada.target.offsetHeight; });
  observador.observe(hoja.value);
  await Promise.all([cargarZonas(), cargarActivo()]);
  if (!viaje.value && zonas.value.length > 0) origen.value = { ...zonas.value[0].centro };
  iniciarCercanos();
  vigilancia = setInterval(() => { if (!viaje.value) cargarActivo(); }, VIGILANCIA_MS);
});

onBeforeUnmount(() => {
  observador?.disconnect();
  clearTimeout(esperaDeEstimacion);
  clearInterval(vigilancia);
});
</script>

<template>
  <div class="relative h-full overflow-hidden">
    <MapaVivo
      :zonas="zonas" :enfoque="enfoque" :pines="pines" :autos="viaje ? [] : autos" :choferes="choferes" :margen="margen"
      :seguir="Boolean(viaje)" :seleccionable="!viaje" @elegir="elegir"
    />

    <section ref="hoja" class="hoja" aria-live="polite">
      <div class="hoja-asa" />

      <div v-if="!viaje" class="space-y-3">
        <h1 class="text-2xl font-extrabold tracking-tight">¿A dónde vamos?</h1>

        <div v-if="agendado" role="status" class="alert alert-success text-sm">
          <span>{{ agendado }} <RouterLink to="/mis-viajes" class="link font-semibold">Ver mis viajes</RouterLink></span>
        </div>

        <div role="tablist" class="tabs tabs-boxed">
          <button role="tab" class="tab flex-1" :class="{ 'tab-active': modo === 'ahora' }" @click="modo = 'ahora'">Ahora</button>
          <button role="tab" class="tab flex-1" :class="{ 'tab-active': modo === 'agendar' }" @click="modo = 'agendar'">Agendar</button>
        </div>

        <CampoDeUbicacion
          tipo="origen" titulo="Origen" :valor="origen" :etiqueta="etiquetaDe(origen)" :activo="campoActivo === 'origen'"
          :error="errorDeOrigen" @activar="campoActivo = 'origen'"
        >
          <button class="btn btn-ghost btn-circle btn-sm" aria-label="Usar mi ubicación" title="Usar mi ubicación" @click.stop="usarMiUbicacion">
            <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
          </button>
        </CampoDeUbicacion>
        <CampoDeUbicacion
          tipo="destino" titulo="Destino" :valor="destino" :etiqueta="etiquetaDe(destino)" :activo="campoActivo === 'destino'"
          @activar="campoActivo = 'destino'" @limpiar="quitarDestino"
        />

        <p v-if="avisoDeUbicacion" class="text-sm text-warning">{{ avisoDeUbicacion }}</p>
        <p v-else-if="!destino" class="px-1 text-sm opacity-60">Tocá el mapa para elegir el {{ campoActivo }}. Podés arrastrarlo y hacer zoom.</p>

        <div v-if="modo === 'agendar'" class="space-y-2">
          <label class="form-control">
            <span class="mb-1 text-xs font-medium uppercase tracking-wide opacity-60">Fecha y hora</span>
            <input v-model="programadoPara" type="datetime-local" class="input input-bordered w-full" aria-label="Fecha y hora del viaje">
          </label>
          <div class="flex flex-wrap gap-2">
            <button class="btn btn-xs btn-outline" @click="programarEn(MINUTOS_POR_HORA + 30)">En 90 min</button>
            <button class="btn btn-xs btn-outline" @click="programarEn(MINUTOS_POR_HORA * 3)">En 3 h</button>
            <button class="btn btn-xs btn-outline" @click="programarManiana">Mañana 9:00</button>
          </div>
        </div>

        <div v-else-if="origen && origenEnZona" class="flex items-center gap-2 px-1 text-sm">
          <template v-if="!autosCargados">
            <span class="loading loading-dots loading-xs" />
            <span class="opacity-60">Buscando choferes cerca…</span>
          </template>
          <template v-else-if="hayChoferes">
            <span class="inline-block h-2.5 w-2.5 rounded-full bg-success" />
            <span class="font-medium">{{ autos.length }} {{ autos.length === 1 ? 'chofer disponible' : 'choferes disponibles' }} cerca<template v-if="masCercano !== null"> · el más cercano a {{ distancia(masCercano) }}</template></span>
          </template>
          <template v-else>
            <span class="inline-block h-2.5 w-2.5 rounded-full bg-warning" />
            <span class="font-medium text-warning">No hay choferes disponibles cerca ahora. Probá en un momento.</span>
          </template>
        </div>

        <div v-if="estimando" class="skeleton h-16 w-full" />
        <div v-else-if="estimacion" class="stats w-full overflow-hidden bg-base-200">
          <div class="stat px-3 py-2">
            <div class="stat-title text-xs">Distancia</div>
            <div class="stat-value text-lg">{{ distancia(estimacion.distanciaM) }}</div>
          </div>
          <div class="stat px-3 py-2">
            <div class="stat-title text-xs">Tiempo</div>
            <div class="stat-value text-lg">{{ duracion(estimacion.duracionS) }}</div>
          </div>
          <div class="stat px-3 py-2">
            <div class="stat-title text-xs">Precio</div>
            <div class="stat-value text-lg">{{ precio(estimacion.precioEstimadoCent) }}</div>
          </div>
        </div>
        <div v-else-if="errorDeEstimacion" role="alert" class="alert alert-warning text-sm"><span>{{ errorDeEstimacion }}</span></div>

        <div v-if="error" role="alert" class="alert alert-error text-sm"><span>{{ error }}</span></div>

        <button v-if="modo === 'agendar'" class="btn btn-primary btn-block btn-lg" :disabled="!puedeAgendar" @click="agendar">
          <span v-if="cargando" class="loading loading-spinner loading-sm" />
          {{ estimacion ? `Agendar viaje · ${precio(estimacion.precioEstimadoCent)}` : 'Agendar viaje' }}
        </button>
        <button v-else class="btn btn-primary btn-block btn-lg" :disabled="!puedePedir" @click="pedirViaje(trayecto)">
          <span v-if="cargando" class="loading loading-spinner loading-sm" />
          {{ estimacion ? `Pedir viaje · ${precio(estimacion.precioEstimadoCent)}` : 'Pedir viaje' }}
        </button>
      </div>

      <div v-else class="space-y-4">
        <div class="flex items-center justify-between gap-3">
          <InsigniaEstado :estado="viaje.estado" />
          <span class="text-sm opacity-60">Viaje {{ cortarId(viaje.id) }}</span>
        </div>

        <ComprobanteDeViaje v-if="finalizado" :viaje="viaje" :cobro="viaje.cobro ?? null" :chofer="chofer" rol="pasajero" />

        <div v-else class="flex items-end justify-between">
          <div>
            <div class="text-xs uppercase tracking-wide opacity-60">{{ viaje.precioFinalCent !== null ? 'Precio final' : 'Precio estimado' }}</div>
            <div class="text-3xl font-extrabold tracking-tight">{{ precio(viaje.precioFinalCent ?? viaje.precioEstimadoCent) }}</div>
          </div>
          <div v-if="conexion && activo" class="flex items-center gap-2 text-xs font-medium opacity-70">
            <span class="inline-block h-2 w-2 rounded-full" :class="conexion === 'conectada' ? 'bg-success' : 'bg-warning'" />
            {{ ETIQUETA_CONEXION[conexion] }}
          </div>
        </div>

        <div v-if="chofer && !finalizado" class="flex items-center gap-3 rounded-box bg-base-200 p-3">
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
