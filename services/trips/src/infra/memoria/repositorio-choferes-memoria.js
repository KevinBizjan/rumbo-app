import { Chofer } from '../../dominio/chofer.js';
import { NoEncontrado } from '../../dominio/errores.js';
import { crearTablasMemoria } from './tablas-memoria.js';

export function crearRepositorioChoferesMemoria(tablas = crearTablasMemoria()) {
  function leer(usuarioId) {
    const datos = tablas.choferes.get(usuarioId);
    return datos ? new Chofer(structuredClone(datos)) : null;
  }

  return {
    async buscarPorId(usuarioId) {
      return leer(usuarioId);
    },

    // El mutex de la unidad de trabajo ya serializa las transacciones: no hace falta retener nada más.
    async bloquearPorId(usuarioId) {
      return leer(usuarioId);
    },

    async buscarDisponibles(usuarioIds) {
      return usuarioIds
        .filter((usuarioId) => tablas.choferes.get(usuarioId)?.habilitado && tablas.choferes.get(usuarioId).disponible)
        .map(leer);
    },

    async listar({ habilitado }) {
      return [...tablas.choferes.values()]
        .filter((datos) => habilitado === null || datos.habilitado === habilitado)
        .sort((a, b) => a.nombre.localeCompare(b.nombre) || a.usuarioId.localeCompare(b.usuarioId))
        .map((datos) => leer(datos.usuarioId));
    },

    async guardarPerfil({ usuarioId, nombre, patente, modelo, ahora }) {
      const existente = tablas.choferes.get(usuarioId);
      tablas.choferes.set(usuarioId, existente
        ? { ...existente, nombre, patente, modelo }
        : { usuarioId, nombre, patente, modelo, habilitado: false, disponible: false, creadoEn: ahora });
      return leer(usuarioId);
    },

    async guardar(chofer) {
      const existente = tablas.choferes.get(chofer.usuarioId);
      if (!existente) throw new NoEncontrado();
      tablas.choferes.set(chofer.usuarioId, { ...existente, habilitado: chofer.habilitado, disponible: chofer.disponible });
      return leer(chofer.usuarioId);
    },
  };
}
