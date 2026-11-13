<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import ComprobanteDeViaje from '../components/comprobante-de-viaje.vue';
import InsigniaEstado from '../components/insignia-estado.vue';
import MapaVivo from '../components/mapa-vivo.vue';
import { useAhora } from '../composables/use-ahora.js';
import { useChofer } from '../composables/use-chofer.js';
import { usePantallaAncha } from '../composables/use-pantalla-ancha.js';
import { useSesion } from '../composables/use-sesion.js';
import { useZonas } from '../composables/use-zonas.js';
import { cortarId, hace, precio, segundosHasta } from '../lib/formato.js';

const { token } = useSesion();
const {
  perfil, sinPerfil, habilitado, disponible, ofertas, viaje, posicion, ultimoEnvio, comprobante, cargando, error,
  iniciarSesion, guardarPerfil, cambiarDisponibilidad, elegirPosicion, fijarPosicionInicial, aceptar, marcarEnCamino, iniciar, finalizar, cancelar,
} = useChofer(token);
const { zonas, cargar: cargarZonas } = useZonas(token);
const ahora = useAhora();
const ancha = usePantallaAncha();

const RADIO_DE_ENCUADRE_M = 4000;
const SEGUNDOS_DE_UNA_OFERTA = 20;
const ACCION_POR_ESTADO = {
  asignado: { texto: 'Voy en camino', ejecutar: () => marcarEnCamino() },
  chofer_en_camino: { texto: 'Iniciar viaje', ejecutar: () => iniciar() },
  en_curso: { texto: 'Finalizar viaje', ejecutar: () => finalizar() },
};

const editando = ref(false);
const formulario = reactive({ nombre: '', patente: '', modelo: '' });
const motivo = ref('');
const hoja = ref(null);
const altoHoja = ref(380);
let observador = null;

const accion = computed(() => (viaje.value ? ACCION_POR_ESTADO[viaje.value.estado] : null));
const mostrarFormulario = computed(() => sinPerfil.value || editando.value);
const enfoque = computed(() => (zonas.value.length > 0 ? { centro: zonas.value[0].centro, radioM: RADIO_DE_ENCUADRE_M } : null));

const pines = computed(() => {
  const referencia = viaje.value ?? ofertas.value[0];
  if (!referencia) return [];
  return [
    { id: 'origen', tipo: 'origen', etiqueta: 'Retiro', ...referencia.origen },
    { id: 'destino', tipo: 'destino', etiqueta: 'Destino', ...referencia.destino },
  ];
});

const choferes = computed(() => (posicion.value ? [{ id: 'yo', etiqueta: 'Yo', ...posicion.value }] : []));

const margen = computed(() => (ancha.value
  ? { arriba: 110, abajo: 80, izquierda: 520, derecha: 80 }
  : { arriba: 110, abajo: altoHoja.value + 36, izquierda: 50, derecha: 50 }));

function editarPerfil() {
  Object.assign(formulario, { nombre: perfil.value.nombre, patente: perfil.value.patente, modelo: perfil.value.modelo });
  editando.value = true;
}

async function guardar() {
  await guardarPerfil({ nombre: formulario.nombre.trim(), patente: formulario.patente.trim(), modelo: formulario.modelo.trim() });
  if (!error.value) editando.value = false;
}

const restante = (oferta) => segundosHasta(oferta.venceEn, ahora.value);
const progreso = (oferta) => Math.min(restante(oferta), SEGUNDOS_DE_UNA_OFERTA);

watch(() => viaje.value?.id, () => { motivo.value = ''; });

onMounted(async () => {
  observador = new ResizeObserver(([entrada]) => { altoHoja.value = entrada.target.offsetHeight; });
  observador.observe(hoja.value);
  await cargarZonas();
  if (zonas.value.length > 0) fijarPosicionInicial(zonas.value[0].centro);
  await iniciarSesion();
});

onBeforeUnmount(() => observador?.disconnect());
</script>

<template>
  <div class="relative h-full overflow-hidden">
    <MapaVivo
      :zonas="zonas" :enfoque="enfoque" :pines="pines" :choferes="choferes" :margen="margen"
      :seguir="Boolean(viaje)" :seleccionable="!viaje" @elegir="elegirPosicion"
    />

    <section ref="hoja" class="hoja" aria-live="polite">
      <div class="hoja-asa" />

      <div class="space-y-4">
        <div class="flex items-center justify-between gap-3">
          <div>
            <h1 class="text-2xl font-extrabold tracking-tight">{{ viaje ? 'Viaje en curso' : 'Estoy conduciendo' }}</h1>
            <p v-if="perfil" class="text-sm opacity-60">{{ perfil.nombre }} · {{ perfil.modelo }} · {{ perfil.patente }}</p>
          </div>
          <label v-if="perfil && !viaje" class="flex cursor-pointer flex-col items-center gap-1">
            <input
              type="checkbox" class="toggle toggle-success toggle-lg" :checked="disponible"
              :disabled="!habilitado || cargando || Boolean(viaje)" aria-label="Disponible para recibir viajes"
              @change="cambiarDisponibilidad($event.target.checked)"
            >
            <span class="text-xs font-medium" :class="disponible ? 'text-success' : 'opacity-60'">{{ disponible ? 'Disponible' : 'Desconectado' }}</span>
          </label>
        </div>

        <div v-if="error" role="alert" class="alert alert-error text-sm"><span>{{ error }}</span></div>
        <template v-if="comprobante">
          <ComprobanteDeViaje :viaje="comprobante" :cobro="comprobante.cobro ?? null" rol="chofer" />
          <button class="btn btn-primary btn-block" @click="comprobante = null">Listo</button>
        </template>

        <form v-if="mostrarFormulario" class="space-y-3" @submit.prevent="guardar">
          <p class="text-sm opacity-70">{{ sinPerfil ? 'Cargá los datos de tu vehículo para empezar.' : 'Editá los datos de tu vehículo.' }}</p>
          <input v-model="formulario.nombre" required maxlength="100" placeholder="Nombre" class="input input-bordered w-full">
          <div class="grid grid-cols-2 gap-3">
            <input v-model="formulario.patente" required maxlength="20" placeholder="Patente" class="input input-bordered w-full">
            <input v-model="formulario.modelo" required maxlength="100" placeholder="Modelo" class="input input-bordered w-full">
          </div>
          <div class="flex gap-2">
            <button class="btn btn-primary flex-1" :disabled="cargando">Guardar</button>
            <button v-if="editando" type="button" class="btn btn-ghost" @click="editando = false">Cancelar</button>
          </div>
        </form>

        <template v-else-if="perfil">
          <p v-if="!habilitado" class="rounded-box bg-warning/15 p-3 text-sm">
            Un administrador todavía no habilitó tu cuenta. Cuando lo haga vas a poder ponerte disponible.
          </p>

          <div v-if="viaje" class="space-y-3 rounded-box bg-base-200 p-4">
            <div class="flex items-center justify-between">
              <InsigniaEstado :estado="viaje.estado" />
              <span class="text-sm opacity-60">Viaje {{ cortarId(viaje.id) }}</span>
            </div>
            <div class="text-3xl font-extrabold tracking-tight">{{ precio(viaje.precioEstimadoCent) }}</div>
            <button v-if="accion" class="btn btn-primary btn-block btn-lg" :disabled="cargando" @click="accion.ejecutar()">{{ accion.texto }}</button>
            <details class="collapse collapse-arrow bg-base-100">
              <summary class="collapse-title min-h-0 py-2 text-sm font-medium">Cancelar el viaje</summary>
              <div class="collapse-content space-y-2">
                <input v-model="motivo" maxlength="500" placeholder="Motivo (obligatorio)" class="input input-bordered input-sm w-full">
                <button class="btn btn-outline btn-error btn-sm btn-block" :disabled="cargando || motivo.trim() === ''" @click="cancelar(motivo)">Cancelar viaje</button>
              </div>
            </details>
          </div>

          <template v-else>
            <ul v-if="ofertas.length > 0" class="space-y-3">
              <li v-for="oferta in ofertas" :key="oferta.viajeId" class="space-y-2 rounded-box border-2 border-primary p-4">
                <div class="flex items-center justify-between">
                  <span class="text-xl font-extrabold">{{ precio(oferta.precioEstimadoCent) }}</span>
                  <span class="text-sm font-medium opacity-70">vence en {{ restante(oferta) }} s</span>
                </div>
                <progress class="progress progress-primary w-full" :value="progreso(oferta)" :max="SEGUNDOS_DE_UNA_OFERTA" />
                <button class="btn btn-primary btn-block" :disabled="cargando || restante(oferta) === 0" @click="aceptar(oferta.viajeId)">Aceptar viaje</button>
              </li>
            </ul>
            <div v-else-if="disponible" class="flex items-center gap-3 rounded-box bg-base-200 p-4">
              <span class="loading loading-ring loading-md text-success" />
              <span class="text-sm font-medium">Esperando viajes cerca tuyo…</span>
            </div>
            <p v-else-if="habilitado" class="rounded-box bg-base-200 p-4 text-sm opacity-70">Activá "Disponible" para recibir ofertas de viaje.</p>

            <p v-if="posicion" class="px-1 text-sm">
              <span class="opacity-60">Tu posición: </span>
              <span class="font-mono">{{ posicion.lat.toFixed(5) }}, {{ posicion.lng.toFixed(5) }}</span>
              <span v-if="ultimoEnvio" class="opacity-60"> · enviada {{ hace(ultimoEnvio, ahora) }}</span>
              <span v-else-if="disponible" class="opacity-60"> · todavía sin enviar</span>
            </p>
            <p class="px-1 text-sm opacity-60">Tocá el mapa para cambiar tu posición. Se envía sola mientras estás disponible.</p>
            <button class="btn btn-ghost btn-sm" @click="editarPerfil">Editar mi vehículo</button>
          </template>
        </template>
      </div>
    </section>
  </div>
</template>
