<script setup>
import BarraSuperior from './components/barra-superior.vue';
</script>

<template>
  <div class="relative h-full bg-base-100 text-base-content">
    <BarraSuperior />
    <RouterView />
  </div>
</template>
