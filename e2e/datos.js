// Todo lo que alguien querría cambiar para probar otra cosa vive en este archivo; las pruebas lo importan.
const entorno = process.env;

export const URL_BASE = entorno.E2E_URL ?? 'http://localhost:8088';
export const LENTO_MS = Number(entorno.E2E_LENTO ?? 0);

// Dónde guarda el front la sesión (frontend/src/lib/sesion.js): sessionStorage, no localStorage ni cookies.
export const CLAVE_DE_SESION = 'rumbo.sesion';

// Usuarios y contraseñas de prueba: son los del README (los crea npm run setup / produccion:local).
const claveDe = (variable, porDefecto) => entorno[variable] ?? porDefecto;

export const USUARIOS = {
  pasajero: { email: 'pasajero1@rumbo.test', clave: claveDe('E2E_CLAVE_PASAJERO', 'Pasajero-2026-Rumbo'), rol: 'pasajero', ruta: '/pasajero', titulo: '¿A dónde vamos?' },
  otroPasajero: { email: 'pasajero2@rumbo.test', clave: claveDe('E2E_CLAVE_PASAJERO', 'Pasajero-2026-Rumbo'), rol: 'pasajero', ruta: '/pasajero', titulo: '¿A dónde vamos?' },
  operador: { email: 'operador@rumbo.test', clave: claveDe('E2E_CLAVE_OPERADOR', 'Operador-2026-Rumbo'), rol: 'operador', ruta: '/operador', titulo: 'Centro de control' },
  administrador: { email: 'admin@rumbo.test', clave: claveDe('E2E_CLAVE_ADMIN', 'Admin-2026-Rumbo'), rol: 'administrador', ruta: '/admin', titulo: 'Administración' },
  // Los cuatro choferes habilitados del seed; chofer5 no está habilitado y no se usa.
  choferes: [1, 2, 3, 4].map((numero) => ({
    email: `chofer${numero}@rumbo.test`,
    clave: claveDe('E2E_CLAVE_CHOFER', 'Chofer-2026-Rumbo'),
    rol: 'chofer',
    ruta: '/chofer',
    titulo: 'Estoy conduciendo',
    nombre: ['Chofer Uno', 'Chofer Dos', 'Chofer Tres', 'Chofer Cuatro'][numero - 1],
    vehiculo: ['Toyota Etios · AA101AA', 'Chevrolet Onix · AA102AA', 'Volkswagen Gol · AA103AA', 'Fiat Cronos · AA104AA'][numero - 1],
  })),
};

export const CONTRASENA_INCORRECTA = 'una-contrasena-que-no-es';

// El origen es el centro de la zona Resistencia del seed. El destino queda a unos 3 km, dentro de la zona.
export const VIAJE = {
  origen: { lat: -27.4512, lng: -58.9867 },
  destino: { lat: -27.465, lng: -58.96 },
};

// A unos 17 km del centro: la zona del seed tiene 15 km de radio.
export const ORIGEN_FUERA_DE_ZONA = { lat: -27.3, lng: -58.9867 };

// El servidor rechaza agendar con menos de PROGRAMADO_MIN_ANTICIPACION_MIN minutos (60 por defecto).
export const PROGRAMADO = {
  minutosDeAnticipacion: 90,
  minutosInsuficientes: 10,
};

// Choferes que reciben la oferta y aceptan a la vez. Entre 2 y 3: el servidor ofrece de a OLEADA_TAMANO (3).
export const CARRERA = { choferesQueCompiten: 2 };

export const ESPERAS = {
  pantallaMs: 10_000,
  // El panel del chofer consulta sus ofertas cada 2 s.
  ofertaMs: 15_000,
  pruebaMs: 90_000,
};
