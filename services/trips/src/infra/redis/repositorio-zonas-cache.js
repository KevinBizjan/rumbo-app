import { crearLecturaConCache } from './lectura-con-cache.js';

const CLAVE_TODAS = 'zonas';
const CLAVE_ACTIVAS = 'zonas-activas';

export function crearRepositorioZonasConCache({ base, ...opciones }) {
  const lectura = crearLecturaConCache(opciones);

  return {
    listar: () => lectura.leer(CLAVE_TODAS, 'zonas', () => base.listar()),

    listarActivas: () => lectura.leer(CLAVE_ACTIVAS, 'zonas', () => base.listarActivas()),

    async guardar(zona) {
      const guardada = await base.guardar(zona);
      await lectura.invalidar(CLAVE_TODAS, CLAVE_ACTIVAS);
      return guardada;
    },
  };
}
