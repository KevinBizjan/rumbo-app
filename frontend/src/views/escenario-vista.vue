<script setup>
import { computed } from 'vue';
import InsigniaEstado from '../components/insignia-estado.vue';
import { useAhora } from '../composables/use-ahora.js';
import { useEscenario } from '../composables/use-escenario.js';
import { config } from '../config.js';
import { cortarId, ETIQUETA_ESTADO, hora, precio, segundosHasta } from '../lib/formato.js';

const {
  pasajero, choferes, resultados, preparado, ocupado, error,
  preparar, pedirViaje, aceptar, aceptarALaVez, cancelarViaje, cancelarYAceptar, alternarApp,
} = useEscenario();
const ahora = useAhora(500);

const hayViaje = computed(() => pasajero.viajeId !== null);
const estadoActual = computed(() => pasajero.linea.at(-1)?.estado ?? null);

const PASOS = computed(() => [
  { numero: 1, texto: 'Preparar', ayuda: 'Inicia sesión y deja a los 3 choferes disponibles', accion: preparar, activo: true, principal: !preparado.value },
  { numero: 2, texto: 'Pedir viaje', ayuda: 'El pasajero pide un viaje a los 3 choferes', accion: pedirViaje, activo: preparado.value, principal: preparado.value && !hayViaje.value },
  { numero: 3, texto: 'Aceptar a la vez', ayuda: 'Los 3 aceptan en el mismo instante: gana uno', accion: aceptarALaVez, activo: hayViaje.value, principal: hayViaje.value },
  { numero: 3, texto: 'Cancelar y aceptar a la vez', ayuda: 'El pasajero cancela mientras el chofer 1 acepta', accion: cancelarYAceptar, activo: hayViaje.value, principal: false },
]);
</script>

<template>
  <main class="mx-auto max-w-6xl space-y-6 px-4 pb-12 pt-24 sm:px-6">
    <header>
      <h1 class="text-3xl font-extrabold tracking-tight">Escenario de concurrencia</h1>
      <p class="mt-1 opacity-60">Un pasajero y tres choferes en la misma pantalla. Seguí los pasos en orden: las ofertas duran unos 20 segundos.</p>
    </header>

    <div v-if="!config.modoDemo" role="alert" class="alert alert-warning"><span>Esta pantalla no está disponible en este entorno.</span></div>

    <template v-else>
      <section class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <button
          v-for="paso in PASOS" :key="paso.texto" class="btn h-auto flex-col items-start gap-1 px-4 py-3 text-left normal-case"
          :class="paso.principal ? 'btn-primary' : 'btn-outline'" :disabled="!paso.activo || ocupado" @click="paso.accion()"
        >
          <span class="text-xs font-semibold uppercase tracking-wide opacity-70">Paso {{ paso.numero }}</span>
          <span class="text-base font-bold">{{ paso.texto }}</span>
          <span class="whitespace-normal text-xs font-normal opacity-70">{{ paso.ayuda }}</span>
        </button>
      </section>

      <div v-if="error" role="alert" class="alert alert-error text-sm"><span>{{ error }}</span></div>

      <section class="grid gap-4 lg:grid-cols-4">
        <article class="rounded-box border border-base-300 bg-base-100 p-4 shadow-sm">
          <h2 class="font-bold">Pasajero 1</h2>
          <div class="mt-3 flex items-center gap-2">
            <InsigniaEstado v-if="estadoActual" :estado="estadoActual" />
            <span v-else class="text-sm opacity-60">Sin viaje</span>
          </div>
          <p v-if="hayViaje" class="mt-1 text-xs opacity-50">Viaje {{ cortarId(pasajero.viajeId) }}</p>
          <ul class="mt-3 space-y-1 border-l-2 border-secondary pl-3 text-sm">
            <li v-for="paso in pasajero.linea" :key="paso.instante.getTime() + paso.estado">
              <span class="font-mono opacity-60">{{ hora(paso.instante) }}</span> {{ ETIQUETA_ESTADO[paso.estado] }}
            </li>
          </ul>
          <button v-if="hayViaje" class="btn btn-outline btn-error btn-sm mt-3" :disabled="ocupado" @click="cancelarViaje">Cancelar viaje</button>
        </article>

        <article v-for="chofer in choferes" :key="chofer.email" class="rounded-box border border-base-300 bg-base-100 p-4 shadow-sm" :class="{ 'opacity-60': !chofer.abierta }">
          <div class="flex items-center justify-between gap-2">
            <h2 class="font-bold">{{ chofer.etiqueta }}</h2>
            <span class="badge" :class="chofer.abierta ? 'badge-success' : 'badge-ghost'">{{ chofer.abierta ? 'App abierta' : 'App cerrada' }}</span>
          </div>
          <ul v-if="chofer.ofertas.length > 0" class="mt-3 space-y-2">
            <li v-for="oferta in chofer.ofertas" :key="oferta.viajeId" class="rounded-box bg-base-200 p-3">
              <div class="flex items-center justify-between text-sm">
                <span class="font-semibold">{{ precio(oferta.precioEstimadoCent) }}</span>
                <span class="opacity-60">vence en {{ segundosHasta(oferta.venceEn, ahora) }} s</span>
              </div>
              <button class="btn btn-primary btn-sm btn-block mt-2" :disabled="ocupado" @click="aceptar(chofer, oferta.viajeId)">Aceptar</button>
            </li>
          </ul>
          <p v-else class="mt-3 text-sm opacity-60">Sin ofertas</p>
          <button class="btn btn-ghost btn-sm mt-3" @click="alternarApp(chofer)">{{ chofer.abierta ? 'Cerrar app' : 'Abrir app' }}</button>
          <p v-if="!chofer.abierta" class="mt-1 text-xs opacity-60">App cerrada: no consulta ofertas ni envía ubicación.</p>
        </article>
      </section>

      <section class="rounded-box border border-base-300 bg-base-100 p-4 shadow-sm">
        <h2 class="mb-2 font-bold">Resultados</h2>
        <ul v-if="resultados.length > 0" class="space-y-1 font-mono text-sm">
          <li v-for="(linea, indice) in resultados" :key="indice">{{ linea }}</li>
        </ul>
        <p v-else class="text-sm opacity-60">Acá aparece lo que va pasando.</p>
      </section>
    </template>
  </main>
</template>
