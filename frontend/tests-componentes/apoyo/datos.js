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
