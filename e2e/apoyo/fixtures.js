import { test as base, expect } from '@playwright/test';
import { CLAVE_DE_SESION } from '../datos.js';
import { dejarEnEstadoConocido, sesionDe } from './api.js';

export const test = base.extend({
  // Automática: cada prueba empieza y termina sin viajes abiertos y sin choferes disponibles.
  estadoConocido: [async ({ browser }, use) => {
    await dejarEnEstadoConocido();
    await use(browser);
    await dejarEnEstadoConocido();
  }, { auto: true }],

  // Abre un navegador aparte (contexto) con la sesión del usuario ya iniciada por API, sin pasar por la pantalla de login.
  // La sesión va a sessionStorage (así la guarda el front), que storageState de Playwright no incluye: se carga antes de que corra la página.
  abrirComo: async ({ browser }, use) => {
    const contextos = [];
    await use(async (usuario) => {
      const sesion = await sesionDe(usuario);
      const contexto = await browser.newContext();
      await contexto.addInitScript(([clave, valor]) => {
        if (!sessionStorage.getItem(clave)) sessionStorage.setItem(clave, valor);
      }, [CLAVE_DE_SESION, JSON.stringify(sesion)]);
      contextos.push(contexto);
      return contexto.newPage();
    });
    await Promise.all(contextos.map((contexto) => contexto.close()));
  },
});

export { expect };
