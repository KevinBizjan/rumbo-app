export const CENTRO = { lat: -27.4512, lng: -58.9867 };
export const FUERA_DE_LA_ZONA = { lat: -27.9, lng: -58.5 };

export const zonaDePrueba = (cambios = {}) => ({ id: 'zona-1', nombre: 'Resistencia', centro: { ...CENTRO }, radioM: 5000, ...cambios });

export const viajeDePrueba = (cambios = {}) => ({
  id: '3f2a9c10-aaaa-4bbb-8ccc-0123456789ab',
  estado: 'solicitado',
  origen: { ...CENTRO },
  destino: { lat: CENTRO.lat + 0.01, lng: CENTRO.lng + 0.01 },
  precioEstimadoCent: 85000,
  precioFinalCent: null,
  distanciaEstM: 3200,
  creadoEn: '2030-01-01T10:00:00.000Z',
  programadoPara: null,
  motivoCancelacion: null,
  ...cambios,
});

export const perfilDeChofer = (cambios = {}) => ({
  id: 'chofer-1', nombre: 'Marcos Gómez', patente: 'AB123CD', modelo: 'Fiat Cronos', habilitado: true, disponible: false, ...cambios,
});

export const estimacionDePrueba = (cambios = {}) => ({ distanciaM: 3200, duracionS: 540, precioEstimadoCent: 85000, ...cambios });

export const cobroDePrueba = (cambios = {}) => ({
  id: 'cobro-1', montoCent: 91500, estado: 'aprobado', referencia: 'ref-abc123', creadoEn: '2030-01-01T10:20:01.000Z', ...cambios,
});

export const viajeFinalizadoDePrueba = (cambios = {}) => viajeDePrueba({
  id: 'v1',
  estado: 'finalizado',
  choferId: 'chofer-1',
  precioFinalCent: 91500,
  distanciaRealM: 3400,
  duracionRealS: 612,
  baseTarifaFinal: 'recorrido_real',
  finalizadoEn: '2030-01-01T10:20:00.000Z',
  cobro: cobroDePrueba(),
  ...cambios,
});
