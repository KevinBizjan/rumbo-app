// Los archivos se empaquetan con la app: la medición se ve igual sin internet y sin servidor de archivos.
const ARCHIVOS = import.meta.glob('../../../docs/mediciones-datos/*.json', { eager: true, import: 'default' });

export function conjuntosDe(definiciones) {
  return definiciones.map(({ archivo, etiqueta, clase }) => ({
    etiqueta,
    clase,
    corridas: ARCHIVOS[`../../../docs/mediciones-datos/${archivo}`] ?? [],
  }));
}
