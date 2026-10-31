<script setup>
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { config } from '../config.js';
import { useSesion } from '../composables/use-sesion.js';
import { mensajeDeError } from '../lib/api.js';
import { claveDe, guardarClaves, leerClaves, ROLES_DE_PRUEBA, USUARIOS_DEMO } from '../lib/demo.js';
import { RUTA_DE_ROL } from '../lib/sesion.js';

const DEMOS = [
  { ruta: '/escenario', titulo: 'Escenario', detalle: 'Concurrencia: un viaje, tres choferes' },
  { ruta: '/observabilidad', titulo: 'Observabilidad', detalle: 'Servicios, errores y logs' },
  { ruta: '/mediciones', titulo: 'Mediciones', detalle: 'Resultados medidos' },
];

const router = useRouter();
const { entrar, registrar } = useSesion();

const pestana = ref('entrar');
const cargando = ref(false);
const error = ref('');
const acceso = reactive({ email: '', password: '' });
const alta = reactive({ nombre: '', email: '', password: '', rol: 'pasajero' });
const claves = reactive({ ...Object.fromEntries(ROLES_DE_PRUEBA.map((rol) => [rol, ''])), ...leerClaves() });

async function ejecutar(accion) {
  cargando.value = true;
  error.value = '';
  try {
    const sesion = await accion();
    router.push(RUTA_DE_ROL[sesion.usuario.rol]);
  } catch (falla) {
    error.value = mensajeDeError(falla);
  } finally {
    cargando.value = false;
  }
}

const iniciar = () => ejecutar(() => entrar(acceso.email, acceso.password));
const registrarse = () => ejecutar(() => registrar({ ...alta, nombre: alta.nombre.trim() }));
const entrarComo = (usuario) => ejecutar(() => entrar(usuario.email, claveDe(usuario.rol)));
const guardar = () => guardarClaves({ ...claves });
</script>

<template>
  <main class="grid min-h-full lg:grid-cols-2">
    <section class="relative hidden overflow-hidden bg-neutral p-12 text-neutral-content lg:flex lg:flex-col lg:justify-end">
      <svg class="absolute inset-0 h-full w-full opacity-30" aria-hidden="true">
        <defs>
          <pattern id="rejilla-hero" width="64" height="64" patternUnits="userSpaceOnUse">
            <path d="M64 0H0V64" fill="none" stroke="currentColor" stroke-opacity="0.25" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#rejilla-hero)" />
        <path d="M60 520 C 220 420, 300 560, 460 360 S 700 300, 760 140" fill="none" class="stroke-accent" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 14" />
        <circle cx="60" cy="520" r="9" class="fill-accent" />
        <rect x="750" y="130" width="20" height="20" rx="4" class="fill-neutral-content" />
      </svg>
      <div class="relative max-w-md">
        <p class="mb-3 text-sm font-semibold uppercase tracking-widest text-accent">Viajes en tiempo real</p>
        <h1 class="text-5xl font-extrabold leading-tight tracking-tight">Pedí un viaje y seguilo en el mapa.</h1>
        <p class="mt-4 text-lg opacity-70">Choferes cercanos, precio estimado antes de pedir y seguimiento en vivo de punta a punta.</p>
      </div>
    </section>

    <section class="flex items-center justify-center p-5 pt-24 sm:p-10 lg:pt-10">
      <div class="w-full max-w-md space-y-5">
        <div>
          <h2 class="text-3xl font-extrabold tracking-tight">{{ pestana === 'entrar' ? 'Bienvenido' : 'Creá tu cuenta' }}</h2>
          <p class="mt-1 opacity-60">{{ pestana === 'entrar' ? 'Ingresá para pedir o conducir.' : 'Registrate como pasajero o chofer.' }}</p>
        </div>

        <div role="tablist" class="tabs tabs-boxed">
          <button role="tab" class="tab flex-1" :class="{ 'tab-active': pestana === 'entrar' }" @click="pestana = 'entrar'">Entrar</button>
          <button role="tab" class="tab flex-1" :class="{ 'tab-active': pestana === 'registro' }" @click="pestana = 'registro'">Registrarme</button>
        </div>

        <form v-if="pestana === 'entrar'" class="space-y-3" @submit.prevent="iniciar">
          <input v-model="acceso.email" type="email" required autocomplete="username" placeholder="Correo" class="input input-bordered w-full">
          <input v-model="acceso.password" type="password" required autocomplete="current-password" placeholder="Contraseña" class="input input-bordered w-full">
          <button class="btn btn-primary btn-block" :disabled="cargando">
            <span v-if="cargando" class="loading loading-spinner loading-sm" />
            Entrar
          </button>
        </form>

        <form v-else class="space-y-3" @submit.prevent="registrarse">
          <input v-model="alta.nombre" type="text" required maxlength="100" placeholder="Nombre" class="input input-bordered w-full">
          <input v-model="alta.email" type="email" required maxlength="254" autocomplete="username" placeholder="Correo" class="input input-bordered w-full">
          <input v-model="alta.password" type="password" required minlength="10" maxlength="128" autocomplete="new-password" placeholder="Contraseña (mínimo 10)" class="input input-bordered w-full">
          <select v-model="alta.rol" class="select select-bordered w-full">
            <option value="pasajero">Quiero viajar (pasajero)</option>
            <option value="chofer">Quiero conducir (chofer)</option>
          </select>
          <button class="btn btn-primary btn-block" :disabled="cargando">
            <span v-if="cargando" class="loading loading-spinner loading-sm" />
            Crear cuenta
          </button>
        </form>

        <div v-if="error" role="alert" class="alert alert-error text-sm">
          <span>{{ error }}</span>
        </div>

        <div v-if="config.modoDemo" class="grid gap-2 sm:grid-cols-3">
          <RouterLink v-for="demo in DEMOS" :key="demo.ruta" :to="demo.ruta" class="rounded-box border border-base-300 bg-base-100 p-3 transition hover:border-primary">
            <span class="block text-sm font-bold">{{ demo.titulo }}</span>
            <span class="block text-xs opacity-60">{{ demo.detalle }}</span>
          </RouterLink>
        </div>

        <div v-if="config.modoDemo" class="collapse collapse-arrow rounded-box border border-base-300 bg-base-100">
          <input type="checkbox">
          <div class="collapse-title text-sm font-semibold">Accesos rápidos (modo demo)</div>
          <div class="collapse-content space-y-3">
            <p class="text-xs opacity-60">Escribí cada contraseña una vez: se guarda solo en esta pestaña.</p>
            <div class="grid grid-cols-2 gap-2">
              <input
                v-for="rol in ROLES_DE_PRUEBA" :key="rol" v-model="claves[rol]" type="password" autocomplete="off"
                :placeholder="`Contraseña ${rol}`" class="input input-bordered input-sm" @input="guardar"
              >
            </div>
            <div class="flex flex-wrap gap-2">
              <button v-for="usuario in USUARIOS_DEMO" :key="usuario.email" class="btn btn-sm btn-outline" :disabled="cargando" @click="entrarComo(usuario)">
                {{ usuario.etiqueta }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  </main>
</template>
