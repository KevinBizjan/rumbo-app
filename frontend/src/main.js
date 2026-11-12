import { createApp } from 'vue';
import App from './App.vue';
import { useSesion } from './composables/use-sesion.js';
import { registrarAlVencerLaSesion } from './lib/api.js';
import { router } from './router.js';
import './estilos.css';

registrarAlVencerLaSesion(() => {
  useSesion().salir();
  router.push('/');
});

createApp(App).use(router).mount('#app');
