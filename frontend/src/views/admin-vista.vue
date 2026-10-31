<script setup>
import { ref } from 'vue';
import PanelChoferes from '../components/panel-choferes.vue';
import PanelTarifa from '../components/panel-tarifa.vue';
import PanelZonas from '../components/panel-zonas.vue';

const PESTANAS = [
  { id: 'choferes', titulo: 'Choferes' },
  { id: 'tarifa', titulo: 'Tarifa' },
  { id: 'zonas', titulo: 'Zonas' },
];

const pestana = ref('choferes');
</script>

<template>
  <main class="mx-auto max-w-6xl px-4 pb-10 pt-24 sm:px-6">
    <h1 class="text-3xl font-extrabold tracking-tight">Administración</h1>
    <p class="mb-6 mt-1 opacity-60">Habilitá choferes, definí cuánto cuesta un viaje y dónde se puede pedir.</p>

    <div role="tablist" class="tabs tabs-boxed mb-6 w-full sm:w-fit">
      <button
        v-for="item in PESTANAS" :key="item.id" role="tab" class="tab flex-1 sm:flex-none sm:px-8"
        :class="{ 'tab-active': pestana === item.id }" @click="pestana = item.id"
      >
        {{ item.titulo }}
      </button>
    </div>

    <PanelChoferes v-if="pestana === 'choferes'" />
    <PanelTarifa v-else-if="pestana === 'tarifa'" />
    <PanelZonas v-else />
  </main>
</template>
