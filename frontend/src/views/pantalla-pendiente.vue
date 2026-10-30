<script setup>
import { useRoute } from 'vue-router';
import { config } from '../config.js';

const { meta } = useRoute();
</script>

<template>
  <main class="grid min-h-full place-items-center p-5 pt-24">
    <div class="card w-full max-w-md bg-base-100 shadow-xl">
      <div class="card-body items-center text-center">
        <span class="grid h-14 w-14 place-items-center rounded-full bg-secondary/15 text-2xl font-black text-secondary">R</span>
        <h1 class="card-title text-2xl">Pantalla de {{ meta.titulo }}</h1>
        <p class="opacity-70">Esta pantalla se está migrando a la app nueva. Mientras tanto está disponible en la versión actual, donde tenés que iniciar sesión de nuevo.</p>
        <div class="card-actions mt-2">
          <a class="btn btn-primary" :href="`${config.versionActual}/${meta.pagina}`">Abrir la versión actual</a>
        </div>
      </div>
    </div>
  </main>
</template>
