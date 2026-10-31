import { createRouter, createWebHistory } from 'vue-router';
import { leerSesion } from './lib/sesion.js';
import ChoferVista from './views/chofer-vista.vue';
import InicioVista from './views/inicio-vista.vue';
import OperadorVista from './views/operador-vista.vue';
import PantallaPendiente from './views/pantalla-pendiente.vue';
import PasajeroVista from './views/pasajero-vista.vue';

const rutas = [
  { path: '/', component: InicioVista },
  { path: '/pasajero', component: PasajeroVista, meta: { rol: 'pasajero' } },
  { path: '/chofer', component: ChoferVista, meta: { rol: 'chofer' } },
  { path: '/operador', component: OperadorVista, meta: { rol: 'operador' } },
  { path: '/admin', component: PantallaPendiente, meta: { rol: 'administrador', titulo: 'administración', pagina: 'admin.html' } },
  { path: '/:resto(.*)*', redirect: '/' },
];

export const router = createRouter({ history: createWebHistory(), routes: rutas });

router.beforeEach((destino) => {
  const rol = destino.meta.rol;
  if (rol && leerSesion()?.usuario.rol !== rol) return '/';
  return true;
});
