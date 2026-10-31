import { createRouter, createWebHistory } from 'vue-router';
import { leerSesion } from './lib/sesion.js';
import AdminVista from './views/admin-vista.vue';
import ChoferVista from './views/chofer-vista.vue';
import EscenarioVista from './views/escenario-vista.vue';
import HistorialVista from './views/historial-vista.vue';
import InicioVista from './views/inicio-vista.vue';
import MedicionesVista from './views/mediciones-vista.vue';
import ObservabilidadVista from './views/observabilidad-vista.vue';
import OperadorVista from './views/operador-vista.vue';
import PasajeroVista from './views/pasajero-vista.vue';

const rutas = [
  { path: '/', component: InicioVista },
  { path: '/pasajero', component: PasajeroVista, meta: { rol: 'pasajero' } },
  { path: '/observabilidad', component: ObservabilidadVista },
  { path: '/mediciones', component: MedicionesVista },
  { path: '/escenario', component: EscenarioVista },
  { path: '/mis-viajes', component: HistorialVista, meta: { rol: 'pasajero' } },
  { path: '/chofer', component: ChoferVista, meta: { rol: 'chofer' } },
  { path: '/operador', component: OperadorVista, meta: { rol: 'operador' } },
  { path: '/admin', component: AdminVista, meta: { rol: 'administrador' } },
  { path: '/:resto(.*)*', redirect: '/' },
];

export const router = createRouter({ history: createWebHistory(), routes: rutas });

router.beforeEach((destino) => {
  const rol = destino.meta.rol;
  if (rol && leerSesion()?.usuario.rol !== rol) return '/';
  return true;
});
