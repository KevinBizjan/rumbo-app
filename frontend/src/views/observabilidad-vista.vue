<script setup>
import { computed, ref } from 'vue';
import TarjetaDeServicio from '../components/tarjeta-de-servicio.vue';
import { useSalud } from '../composables/use-salud.js';
import { useSesion } from '../composables/use-sesion.js';
import { config } from '../config.js';
import { mensajeAmable, nuevaClave, pedir } from '../lib/api.js';
import { comandoDeLog, ERRORES_CONTROLADOS, PASOS } from '../lib/errores-controlados.js';
import { hora } from '../lib/formato.js';

const { medidas, historia } = useSalud();
const { token, usuario } = useSesion();

const PASOS_DE_LA_CORRECCION = [
  'Copiá la referencia (idCorrelacion) de la respuesta.',
  'Buscala en el log del servicio con el comando de arriba y leé la causa en la línea JSON.',
  'Escribí el test que reproduce el error: tiene que fallar.',
  'Corregí el código hasta que el test pase.',
  'Repetí el pedido: ahora tiene que responder bien.',
];

const GLOSARIO = [
  ['p95', 'El 95 % de los pedidos tarda menos que este valor.'],
  ['Pedidos por segundo', 'Cuánto trabajo atiende el servicio.'],
  ['Tasa de errores', 'Parte de las respuestas que son 5xx.'],
  ['Servicios activos', 'Cuántos servicios responden; si cae, salta la alerta.'],
  ['Memoria y CPU', 'Consumo del proceso; sube con la carga.'],
];

const elegido = ref(ERRORES_CONTROLADOS[0].id);
const resultado = ref(null);
const ejecutando = ref(false);
const aviso = ref('');
const reintento = ref('');

const error = computed(() => ERRORES_CONTROLADOS.find((candidato) => candidato.id === elegido.value));
const comando = computed(() => (resultado.value?.idCorrelacion ? comandoDeLog(error.value.servicio, resultado.value.idCorrelacion, { produccion: config.trips.startsWith('/') }) : ''));
const esDePasajero = computed(() => usuario.value?.rol === 'pasajero' || usuario.value?.rol === 'chofer');

const marcaDelPaso = (paso) => {
  if (!resultado.value) return '';
  const { activos, cortadoEn } = error.value.recorrido;
  if (paso === cortadoEn) return 'border-error text-error font-bold';
  return activos.includes(paso) ? 'border-secondary text-secondary font-semibold' : 'opacity-40';
};

async function ejecutar() {
  aviso.value = '';
  if (error.value.requiereSesion && !esDePasajero.value) {
    aviso.value = 'Este error necesita una sesión de pasajero o de chofer. Entrá desde el inicio.';
    return;
  }
  ejecutando.value = true;
  try {
    resultado.value = { error: error.value, ...(await error.value.ejecutar({ token: token.value })) };
  } finally {
    ejecutando.value = false;
  }
}

async function copiar() {
  try {
    await navigator.clipboard.writeText(comando.value);
    aviso.value = 'Comando copiado.';
  } catch {
    aviso.value = 'Seleccioná el comando y copialo a mano.';
  }
}

async function repetir() {
  if (usuario.value?.rol !== 'pasajero') {
    reintento.value = 'Entrá como pasajero para repetir el pedido.';
    return;
  }
  try {
    const viaje = await pedir('trips', 'POST', '/viajes', {
      token: token.value,
      cuerpo: { origen: { lat: -27.4512, lng: -58.9867 }, destino: { lat: -27.465, lng: -58.97 } },
      clave: nuevaClave(),
    });
    reintento.value = `${hora(new Date())}: viaje ${viaje.id.slice(0, 8)} en estado ${viaje.estado}.`;
  } catch (falla) {
    reintento.value = `${hora(new Date())}: ${mensajeAmable(falla)}`;
  }
}
</script>

<template>
  <main class="mx-auto max-w-5xl space-y-10 px-4 pb-12 pt-24 sm:px-6">
    <header>
      <h1 class="text-3xl font-extrabold tracking-tight">Observabilidad</h1>
      <p class="mt-1 opacity-60">Qué está pasando dentro del sistema: servicios, errores y cómo se encuentran.</p>
    </header>

    <section>
      <h2 class="mb-3 text-xl font-bold">1. Estado de los servicios <span class="text-sm font-normal opacity-50">(cada 2 s)</span></h2>
      <div class="grid gap-3 sm:grid-cols-3">
        <TarjetaDeServicio v-for="medida in medidas" :key="medida.servicio.nombre" :nombre="medida.servicio.nombre" :estado="medida.estado" :ms="medida.ms" />
      </div>
      <ul v-if="historia.length > 0" class="mt-4 space-y-1 text-sm">
        <li v-for="(cambio, indice) in historia" :key="indice" :class="cambio.estado === 'caido' ? 'text-error' : 'text-success'">{{ cambio.texto }}</li>
      </ul>
      <p v-else class="mt-3 text-sm opacity-50">Si un servicio se cae o vuelve, aparece acá.</p>
    </section>

    <section class="space-y-4">
      <h2 class="text-xl font-bold">2. Cómo viaja un error</h2>
      <div class="flex flex-wrap gap-3">
        <select v-model="elegido" class="select select-bordered grow sm:max-w-md" aria-label="Error controlado">
          <option v-for="opcion in ERRORES_CONTROLADOS" :key="opcion.id" :value="opcion.id">{{ opcion.etiqueta }}</option>
        </select>
        <button class="btn btn-primary" :disabled="ejecutando" @click="ejecutar">
          <span v-if="ejecutando" class="loading loading-spinner loading-sm" />
          Ejecutar
        </button>
      </div>
      <p v-if="aviso" class="text-sm text-warning">{{ aviso }}</p>

      <div class="flex flex-wrap items-center gap-2">
        <template v-for="(paso, indice) in PASOS" :key="paso">
          <span v-if="indice > 0" class="opacity-30">→</span>
          <span class="rounded-md border px-2.5 py-1 text-sm" :class="marcaDelPaso(paso) || 'border-base-300'">{{ paso }}</span>
        </template>
      </div>

      <div v-if="resultado" class="grid gap-4 lg:grid-cols-2">
        <div>
          <h3 class="mb-1 text-sm font-semibold uppercase tracking-wide opacity-60">Respuesta real: {{ resultado.estado }} en {{ resultado.ms }} ms</h3>
          <pre class="max-h-64 overflow-auto rounded-box bg-base-200 p-3 text-xs">{{ JSON.stringify(resultado.datos, null, 2) }}</pre>
        </div>
        <div>
          <h3 class="mb-1 text-sm font-semibold uppercase tracking-wide opacity-60">Buscarlo en el log</h3>
          <pre v-if="comando" class="overflow-auto rounded-box bg-neutral p-3 text-xs text-neutral-content">{{ comando }}</pre>
          <p v-else class="text-sm opacity-60">Esta respuesta no trae referencia de correlación.</p>
          <button v-if="comando" class="btn btn-sm btn-outline mt-2" @click="copiar">Copiar comando</button>
        </div>
      </div>
    </section>

    <section class="space-y-3">
      <h2 class="text-xl font-bold">3. Cómo se corrige</h2>
      <ol class="list-decimal space-y-1 pl-5">
        <li v-for="paso in PASOS_DE_LA_CORRECCION" :key="paso">{{ paso }}</li>
      </ol>
      <button class="btn btn-sm btn-primary" @click="repetir">Repetir el pedido</button>
      <p v-if="reintento" class="text-sm">{{ reintento }}</p>
    </section>

    <section class="space-y-3">
      <h2 class="text-xl font-bold">4. Tablero y capturas</h2>
      <a v-if="config.urlGrafana" :href="config.urlGrafana" target="_blank" rel="noopener" class="btn btn-sm btn-outline">Abrir el tablero de Grafana</a>
      <p v-else class="text-sm opacity-60">El tablero de Grafana no está configurado en este entorno.</p>
      <dl class="grid gap-3 sm:grid-cols-2">
        <div v-for="[termino, definicion] in GLOSARIO" :key="termino" class="rounded-box bg-base-200 p-3">
          <dt class="font-semibold">{{ termino }}</dt>
          <dd class="text-sm opacity-70">{{ definicion }}</dd>
        </div>
      </dl>
      <p class="text-sm opacity-60">Las capturas "antes, durante y después" quedan en <code>docs/observabilidad/</code> como respaldo sin internet.</p>
    </section>
  </main>
</template>
