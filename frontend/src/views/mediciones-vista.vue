<script setup>
import GraficoDeBarras from '../components/grafico-de-barras.vue';
import { armarGrupos, ARCHIVOS_CARRERA, ARCHIVOS_TAREA_PESADA, METRICAS_CARRERA, METRICAS_TAREA_PESADA } from '../lib/mediciones.js';
import { conjuntosDe } from '../lib/mediciones-archivos.js';

const tareaPesada = conjuntosDe(ARCHIVOS_TAREA_PESADA);
const carrera = conjuntosDe(ARCHIVOS_CARRERA);

const SECCIONES = [
  {
    titulo: 'Tarea pesada',
    detalle: '500 choferes enviando su ubicación cada 2 s, en tres corridas por escenario. Objetivo de asignación: p95 de 3 s o menos.',
    conjuntos: tareaPesada,
    metricas: METRICAS_TAREA_PESADA,
  },
  {
    titulo: 'Carrera principal',
    detalle: '50 aceptaciones simultáneas del mismo viaje, en tres corridas. Un viaje nunca debería tener más de un chofer.',
    conjuntos: carrera,
    metricas: METRICAS_CARRERA,
  },
];
</script>

<template>
  <main class="mx-auto max-w-5xl px-4 pb-12 pt-24 sm:px-6">
    <h1 class="text-3xl font-extrabold tracking-tight">Mediciones</h1>
    <p class="mb-8 mt-1 opacity-60">Resultados medidos del sistema. El detalle y las conclusiones están en <code>docs/mediciones.md</code>.</p>

    <section v-for="seccion in SECCIONES" :key="seccion.titulo" class="mb-10">
      <h2 class="text-xl font-bold">{{ seccion.titulo }}</h2>
      <p class="mb-5 mt-1 text-sm opacity-60">{{ seccion.detalle }}</p>
      <div class="grid gap-5 lg:grid-cols-2">
        <article v-for="metrica in seccion.metricas" :key="metrica.ruta" class="rounded-box border border-base-300 bg-base-100 p-5 shadow-sm">
          <h3 class="font-semibold">{{ metrica.titulo }}</h3>
          <p class="mb-3 text-xs opacity-60">{{ metrica.hipotesis }}</p>
          <GraficoDeBarras :grupos="armarGrupos(seccion.conjuntos, metrica.ruta)" />
        </article>
      </div>
    </section>
  </main>
</template>
