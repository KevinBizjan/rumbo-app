export function crearRepositorioZonasMemoria(zonasIniciales = []) {
  const zonas = new Map(zonasIniciales.map((zona) => [zona.id, structuredClone(zona)]));

  function ordenadas(filtro) {
    return [...zonas.values()]
      .filter(filtro)
      .sort((a, b) => a.nombre.localeCompare(b.nombre) || a.id.localeCompare(b.id))
      .map((zona) => structuredClone(zona));
  }

  return {
    async listar() {
      return ordenadas(() => true);
    },

    async listarActivas() {
      return ordenadas((zona) => zona.activa);
    },

    async guardar(zona) {
      zonas.set(zona.id, structuredClone(zona));
      return structuredClone(zona);
    },
  };
}
