import { nuevaClave, pedir } from './api.js';

export const PASOS = [
  'cliente',
  'límite de tasa',
  'autenticar',
  'validar (zod)',
  'idempotencia',
  'caso de uso',
  'ErrorDeDominio(codigo)',
  'mapa codigo -> HTTP',
  'manejador único',
  'respuesta + log JSON',
];

const EMAIL_EXISTENTE = 'pasajero1@rumbo.test';
const UUID_INEXISTENTE = '00000000-0000-4000-8000-00000000ffff';

function cuerpoDeRegistro(password) {
  return { email: EMAIL_EXISTENTE, password, nombre: 'Prueba', rol: 'pasajero' };
}

function ignorarError(promesa) {
  return promesa.catch(() => undefined);
}

export const ERRORES_CONTROLADOS = [
  {
    id: 'validacion',
    etiqueta: 'Campo no declarado -> 400 (con sesión de pasajero o chofer)',
    servicio: 'trips',
    requiereSesion: true,
    recorrido: { activos: ['cliente', 'límite de tasa', 'autenticar', 'validar (zod)', 'manejador único', 'respuesta + log JSON'], cortadoEn: 'validar (zod)' },
    ejecutar: ({ token }) => ignorarError(pedir('trips', 'GET', '/viajes?campoInventado=1', { token })),
  },
  {
    id: 'token',
    etiqueta: 'Token inválido -> 401',
    servicio: 'trips',
    requiereSesion: false,
    recorrido: { activos: ['cliente', 'límite de tasa', 'autenticar', 'manejador único', 'respuesta + log JSON'], cortadoEn: 'autenticar' },
    ejecutar: () => ignorarError(pedir('trips', 'GET', '/viajes', { token: 'token.invalido.firmado' })),
  },
  {
    id: 'ajeno',
    etiqueta: 'Viaje ajeno o inexistente -> 404',
    servicio: 'trips',
    requiereSesion: true,
    recorrido: {
      activos: ['cliente', 'límite de tasa', 'autenticar', 'validar (zod)', 'caso de uso', 'ErrorDeDominio(codigo)', 'mapa codigo -> HTTP', 'manejador único', 'respuesta + log JSON'],
      cortadoEn: 'caso de uso',
    },
    ejecutar: ({ token }) => ignorarError(pedir('trips', 'GET', `/viajes/${UUID_INEXISTENTE}`, { token })),
  },
  {
    id: 'conflicto',
    etiqueta: 'Email ya registrado -> 409',
    servicio: 'identity',
    requiereSesion: false,
    recorrido: {
      activos: ['cliente', 'límite de tasa', 'validar (zod)', 'idempotencia', 'caso de uso', 'ErrorDeDominio(codigo)', 'mapa codigo -> HTTP', 'manejador único', 'respuesta + log JSON'],
      cortadoEn: 'caso de uso',
    },
    ejecutar: () => ignorarError(pedir('identity', 'POST', '/auth/registro', { cuerpo: cuerpoDeRegistro('Clave-Cualquiera-1'), clave: nuevaClave() })),
  },
  {
    id: 'clave-reutilizada',
    etiqueta: 'Clave de idempotencia reutilizada -> 422',
    servicio: 'identity',
    requiereSesion: false,
    recorrido: {
      activos: ['cliente', 'límite de tasa', 'validar (zod)', 'idempotencia', 'manejador único', 'respuesta + log JSON'],
      cortadoEn: 'idempotencia',
    },
    ejecutar: async () => {
      const clave = nuevaClave();
      await ignorarError(pedir('identity', 'POST', '/auth/registro', { cuerpo: cuerpoDeRegistro('Clave-Cualquiera-1'), clave }));
      await ignorarError(pedir('identity', 'POST', '/auth/registro', { cuerpo: cuerpoDeRegistro('Clave-Cualquiera-2'), clave }));
    },
  },
  {
    id: 'rafaga',
    etiqueta: 'Ráfaga de logins -> 429 (bloquea el login 1 minuto)',
    servicio: 'identity',
    requiereSesion: false,
    recorrido: { activos: ['cliente', 'límite de tasa', 'manejador único', 'respuesta + log JSON'], cortadoEn: 'límite de tasa' },
    ejecutar: async () => {
      for (let intento = 0; intento < 7; intento += 1) {
        await ignorarError(pedir('identity', 'POST', '/auth/login', { cuerpo: { email: 'nadie@rumbo.test', password: 'incorrecta-123' } }));
      }
    },
  },
  {
    id: 'interno',
    etiqueta: 'Falla no prevista -> 500 (con Postgres apagado)',
    servicio: 'trips',
    requiereSesion: true,
    recorrido: { activos: ['cliente', 'límite de tasa', 'autenticar', 'validar (zod)', 'caso de uso', 'manejador único', 'respuesta + log JSON'], cortadoEn: 'caso de uso' },
    ejecutar: ({ token }) => ignorarError(pedir('trips', 'GET', '/viajes', { token })),
  },
];

export function comandoDeLog(servicio, idCorrelacion) {
  return `docker compose logs ${servicio} | findstr ${idCorrelacion}`;
}
