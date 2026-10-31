<script setup>
defineProps({
  tipo: { type: String, required: true },
  titulo: { type: String, required: true },
  valor: { type: Object, default: null },
  etiqueta: { type: String, default: '' },
  activo: { type: Boolean, default: false },
  error: { type: String, default: '' },
});
defineEmits(['activar', 'limpiar']);

const coordenadas = (punto) => `${punto.lat.toFixed(4)}, ${punto.lng.toFixed(4)}`;
</script>

<template>
  <div>
    <div
      role="button" tabindex="0" class="flex w-full cursor-pointer items-center gap-3 rounded-box border-2 px-4 py-3 text-left transition"
      :class="activo ? 'border-primary bg-base-100 shadow-md' : 'border-transparent bg-base-200 hover:bg-base-300'"
      @click="$emit('activar')" @keydown.enter="$emit('activar')"
    >
      <span v-if="tipo === 'origen'" class="h-3.5 w-3.5 shrink-0 rounded-full bg-success ring-4 ring-success/25" />
      <span v-else class="h-3.5 w-3.5 shrink-0 rounded-sm bg-base-content" />
      <span class="min-w-0 flex-1">
        <span class="block text-xs font-medium uppercase tracking-wide opacity-60">{{ titulo }}</span>
        <span v-if="valor" class="block truncate font-semibold">{{ etiqueta }}</span>
        <span v-else class="block truncate font-medium opacity-50">Tocá el mapa para elegirlo</span>
        <span v-if="valor" class="block truncate text-xs opacity-50">{{ coordenadas(valor) }}</span>
      </span>
      <slot />
      <button v-if="valor && tipo === 'destino'" class="btn btn-ghost btn-circle btn-xs" aria-label="Quitar el destino" @click.stop="$emit('limpiar')">
        <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
    <p v-if="error" class="mt-1 px-2 text-sm text-error">{{ error }}</p>
  </div>
</template>
