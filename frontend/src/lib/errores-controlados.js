import { nuevaClave, pedirDetallado } from './api.js';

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
const RAFAGA_DE_LOGINS = 7;

const cuerpoDeRegistro = () => ({ email: EMAIL_EXISTENTE, password: nuevaClave(), nombre: 'Prueba', rol: 'pasajero' });

export const ERRORES_CONTROLADOS = [
  {
    id: 'validacion',
    etiqueta: 'Campo no declarado: 400',
    servicio: 'trips',
    requiereSesion: true,
    recorrido: { activos: ['cliente', 'límite de tasa', 'autenticar', 'validar (zod)', 'manejador único', 'respuesta + log JSON'], cortadoEn: 'validar (zod)' },
    ejecutar: ({ token }) => pedirDetallado('trips', 'GET', '/viajes?campoInventado=1', { token }),
  },
  {
    id: 'token',
    etiqueta: 'Token inválido: 401',
    servicio: 'trips',
    requiereSesion: false,
    recorrido: { activos: ['cliente', 'límite de tasa', 'autenticar', 'manejador único', 'respuesta + log JSON'], cortadoEn: 'autenticar' },
    ejecutar: () => pedirDetallado('trips', 'GET', '/viajes', { token: 'token.invalido.firmado' }),
  },
  {
    id: 'rol',
    etiqueta: 'Rol no permitido: 403',
    servicio: 'trips',
    requiereSesion: true,
    recorrido: { activos: ['cliente', 'límite de tasa', 'autenticar', 'manejador único', 'respuesta + log JSON'], cortadoEn: 'autenticar' },
    ejecutar: ({ token }) => pedirDetallado('trips', 'GET', '/operador/viajes', { token }),
  },
  {
    id: 'ajeno',
    etiqueta: 'Viaje ajeno o inexistente: 404',
    servicio: 'trips',
    requiereSesion: true,
    recorrido: {
      activos: ['cliente', 'límite de tasa', 'autenticar', 'validar (zod)', 'caso de uso', 'ErrorDeDominio(codigo)', 'mapa codigo -> HTTP', 'manejador único', 'respuesta + log JSON'],
      cortadoEn: 'caso de uso',
    },
    ejecutar: ({ token }) => pedirDetallado('trips', 'GET', `/viajes/${UUID_INEXISTENTE}`, { token }),
  },
  {
    id: 'conflicto',
    etiqueta: 'Email ya registrado: 409',
    servicio: 'identity',
    requiereSesion: false,
    recorrido: {
      activos: ['cliente', 'límite de tasa', 'validar (zod)', 'idempotencia', 'caso de uso', 'ErrorDeDominio(codigo)', 'mapa codigo -> HTTP', 'manejador único', 'respuesta + log JSON'],
      cortadoEn: 'caso de uso',
    },
    ejecutar: () => pedirDetallado('identity', 'POST', '/auth/registro', { cuerpo: cuerpoDeRegistro(), clave: nuevaClave() }),
  },
  {
    id: 'clave-reutilizada',
    etiqueta: 'Clave de idempotencia reutilizada: 422',
    servicio: 'identity',
    requiereSesion: false,
    recorrido: { activos: ['cliente', 'límite de tasa', 'validar (zod)', 'idempotencia', 'manejador único', 'respuesta + log JSON'], cortadoEn: 'idempotencia' },
    ejecutar: async () => {
      const clave = nuevaClave();
      await pedirDetallado('identity', 'POST', '/auth/registro', { cuerpo: cuerpoDeRegistro(), clave });
      return pedirDetallado('identity', 'POST', '/auth/registro', { cuerpo: cuerpoDeRegistro(), clave });
    },
  },
  {
    id: 'rafaga',
    etiqueta: 'Ráfaga de logins: 429 (bloquea el login 1 minuto)',
    servicio: 'identity',
    requiereSesion: false,
    recorrido: { activos: ['cliente', 'límite de tasa', 'manejador único', 'respuesta + log JSON'], cortadoEn: 'límite de tasa' },
    ejecutar: async () => {
      let ultima = null;
      for (let intento = 0; intento < RAFAGA_DE_LOGINS; intento += 1) {
        ultima = await pedirDetallado('identity', 'POST', '/auth/login', { cuerpo: { email: 'nadie@rumbo.test', password: nuevaClave() } });
      }
      return ultima;
    },
  },
  {
    id: 'interno',
    etiqueta: 'Falla no prevista: 500 (con la base apagada)',
    servicio: 'trips',
    requiereSesion: true,
    recorrido: { activos: ['cliente', 'límite de tasa', 'autenticar', 'validar (zod)', 'caso de uso', 'manejador único', 'respuesta + log JSON'], cortadoEn: 'caso de uso' },
    ejecutar: ({ token }) => pedirDetallado('trips', 'GET', '/viajes', { token }),
  },
];

export function comandoDeLog(servicio, idCorrelacion, { produccion = false } = {}) {
  const archivo = produccion ? '-f despliegue/docker-compose.yml ' : '';
  return `docker compose ${archivo}logs ${servicio} | findstr ${idCorrelacion}`;
}
