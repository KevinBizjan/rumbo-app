<script setup>
import { computed, ref } from 'vue';
import { describirPago, importeDelComprobante, lineasDelComprobante, textoDelComprobante } from '../lib/comprobante.js';
import { precio } from '../lib/formato.js';

const props = defineProps({
  viaje: { type: Object, required: true },
  cobro: { type: Object, default: null },
  chofer: { type: Object, default: null },
  rol: { type: String, required: true, validator: (valor) => ['pasajero', 'chofer'].includes(valor) },
});

const FONDO_DEL_SELLO = { aprobado: 'bg-success text-success-content', rechazado: 'bg-error text-error-content', pendiente: 'bg-base-300' };
const TRAZO_DEL_SELLO = { aprobado: 'M5 13l4 4L19 7', rechazado: 'M6 6l12 12M18 6L6 18', pendiente: 'M12 7v5l3 2' };

const pago = computed(() => describirPago(props.cobro, props.rol));
const importe = computed(() => importeDelComprobante(props));
const lineas = computed(() => lineasDelComprobante(props));
const aviso = ref('');

async function copiar() {
  try {
    await navigator.clipboard.writeText(textoDelComprobante(props));
    aviso.value = 'Comprobante copiado.';
  } catch {
    aviso.value = 'No se pudo copiar el comprobante.';
  }
}
</script>

<template>
  <section class="rounded-box border border-base-300 bg-base-200 p-4" aria-label="Comprobante del viaje">
    <div class="flex items-center gap-3">
      <span class="sello grid h-12 w-12 shrink-0 place-items-center rounded-full" :class="FONDO_DEL_SELLO[pago.estado]" aria-hidden="true">
        <svg viewBox="0 0 24 24" class="h-6 w-6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
          <path :d="TRAZO_DEL_SELLO[pago.estado]" />
        </svg>
      </span>
      <div>
        <h2 class="text-lg font-extrabold leading-tight" role="status">{{ pago.titulo }}</h2>
        <p class="text-sm opacity-70">{{ pago.detalle }}</p>
      </div>
    </div>

    <div class="mt-4 text-center">
      <div class="text-xs uppercase tracking-wide opacity-60">Total del viaje</div>
      <div class="text-3xl font-extrabold tracking-tight">{{ precio(importe) }}</div>
    </div>

    <dl class="mt-4 divide-y divide-base-300 text-sm">
      <div v-for="[etiqueta, valor] in lineas" :key="etiqueta" class="flex justify-between gap-4 py-1.5">
        <dt class="opacity-60">{{ etiqueta }}</dt>
        <dd class="text-right font-medium">{{ valor }}</dd>
      </div>
    </dl>

    <button class="btn btn-outline btn-sm btn-block mt-3" @click="copiar">Copiar comprobante</button>
    <p v-if="aviso" aria-live="polite" class="mt-1 text-center text-xs opacity-70">{{ aviso }}</p>
  </section>
</template>
