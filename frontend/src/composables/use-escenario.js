import { onBeforeUnmount, reactive, ref } from 'vue';
import { ErrorApi, mensajeAmable, nuevaClave, pedir } from '../lib/api.js';
import { claveDe } from '../lib/demo.js';
import { ETIQUETA_ESTADO, cortarId, hora } from '../lib/formato.js';
import { desplazar } from '../lib/geo.js';
import { esTerminal, seguirViaje } from '../lib/sse.js';

const CLAVE_DE_CACHE = 'rumbo.escenario';
const REFRESCO_MS = 1000;
const UBICACION_MS = 5000;
const MAXIMO_DE_RESULTADOS = 40;
const ORIGEN = { lat: -27.4512, lng: -58.9867 };
const DESTINO = { lat: -27.465, lng: -58.97 };

const PASAJERO = { email: 'pasajero1@rumbo.test', rol: 'pasajero', etiqueta: 'Pasajero 1' };
const CHOFERES = [
  { email: 'chofer1@rumbo.test', rol: 'chofer', etiqueta: 'Chofer 1', norteM: 100 },
  { email: 'chofer2@rumbo.test', rol: 'chofer', etiqueta: 'Chofer 2', norteM: 300 },
  { email: 'chofer3@rumbo.test', rol: 'chofer', etiqueta: 'Chofer 3', norteM: 500 },
];

function leerCache() {
  try {
    return JSON.parse(sessionStorage.getItem(CLAVE_DE_CACHE) ?? '{}');
  } catch {
    return {};
  }
}

async function iniciarSesionDe(actor) {
  const cache = leerCache();
  const guardada = cache[actor.email];
  if (guardada && new Date(guardada.expiraEn).getTime() > Date.now()) return guardada;
  const sesion = await pedir('identity', 'POST', '/auth/login', { cuerpo: { email: actor.email, password: claveDe(actor.rol) } });
  sessionStorage.setItem(CLAVE_DE_CACHE, JSON.stringify({ ...cache, [actor.email]: sesion }));
  return sesion;
}

async function intentar(accion) {
  try {
    return { estado: 200, resumen: 'ok', datos: await accion() };
  } catch (falla) {
    if (falla instanceof ErrorApi) return { estado: falla.estado, resumen: falla.codigo, datos: null };
    throw falla;
  }
}

export function useEscenario() {
  const pasajero = reactive({ sesion: null, viajeId: null, linea: [], conexion: '' });
  const choferes = reactive(CHOFERES.map((actor) => ({
    ...actor, sesion: null, abierta: true, ofertas: [], posicion: desplazar(ORIGEN, { nortM: actor.norteM, esteM: 0 }),
  })));
  const resultados = ref([]);
  const preparado = ref(false);
  const ocupado = ref(false);
  const error = ref('');
  let seguidor = null;
  let temporizadores = [];

  const anotar = (texto) => { resultados.value = [`${hora(new Date())}  ${texto}`, ...resultados.value].slice(0, MAXIMO_DE_RESULTADOS); };

  async function ejecutar(accion) {
    ocupado.value = true;
    error.value = '';
    try {
      return await accion();
    } catch (falla) {
      error.value = mensajeAmable(falla);
      return undefined;
    } finally {
      ocupado.value = false;
    }
  }

  async function prepararChofer(chofer) {
    await pedir('trips', 'PUT', '/choferes/yo/disponibilidad', { token: chofer.sesion.token, cuerpo: { disponible: true } });
    await pedir('location', 'POST', '/ubicaciones', { token: chofer.sesion.token, cuerpo: chofer.posicion });
  }

  function preparar() {
    return ejecutar(async () => {
      pasajero.sesion = await iniciarSesionDe(PASAJERO);
      for (const chofer of choferes) chofer.sesion = await iniciarSesionDe(chofer);
      await Promise.all(choferes.map(prepararChofer));
      preparado.value = true;
      anotar('Sesiones iniciadas y los tres choferes disponibles cerca del origen.');
    });
  }

  function alEstado(evento) {
    if (pasajero.linea.at(-1)?.estado !== evento.estado) pasajero.linea.push({ estado: evento.estado, instante: new Date() });
  }

  function pedirViaje() {
    return ejecutar(async () => {
      const viaje = await pedir('trips', 'POST', '/viajes', { token: pasajero.sesion.token, cuerpo: { origen: ORIGEN, destino: DESTINO }, clave: nuevaClave() });
      seguidor?.detener();
      Object.assign(pasajero, { viajeId: viaje.id, linea: [] });
      seguidor = seguirViaje({
        viajeId: viaje.id, token: pasajero.sesion.token, alEstado, alPosicion: () => undefined, alConexion: (valor) => { pasajero.conexion = valor; },
      });
      anotar(`${PASAJERO.etiqueta} pidió el viaje ${cortarId(viaje.id)} (${ETIQUETA_ESTADO[viaje.estado]}).`);
    });
  }

  async function aceptar(chofer, viajeId) {
    const resultado = await intentar(() => pedir('trips', 'POST', `/viajes/${viajeId}/aceptar`, { token: chofer.sesion.token, clave: nuevaClave() }));
    anotar(`${chofer.etiqueta} acepta ${cortarId(viajeId)}: ${resultado.estado} ${resultado.resumen}`);
    return resultado;
  }

  function aceptarALaVez() {
    return ejecutar(async () => {
      const resultados2 = await Promise.all(choferes.map((chofer) => aceptar(chofer, pasajero.viajeId)));
      const ganadores = resultados2.filter((resultado) => resultado.estado === 200).length;
      anotar(`Aceptar a la vez: ${ganadores} gana, ${resultados2.length - ganadores} pierden.`);
    });
  }

  function cancelarViaje() {
    return ejecutar(async () => {
      const resultado = await intentar(() => pedir('trips', 'POST', `/viajes/${pasajero.viajeId}/cancelar`, { token: pasajero.sesion.token, cuerpo: {}, clave: nuevaClave() }));
      anotar(`${PASAJERO.etiqueta} cancela: ${resultado.estado} ${resultado.resumen}`);
    });
  }

  function cancelarYAceptar() {
    return ejecutar(async () => {
      const [cancelacion, aceptacion] = await Promise.all([
        intentar(() => pedir('trips', 'POST', `/viajes/${pasajero.viajeId}/cancelar`, { token: pasajero.sesion.token, cuerpo: {}, clave: nuevaClave() })),
        aceptar(choferes[0], pasajero.viajeId),
      ]);
      const final = await pedir('trips', 'GET', `/viajes/${pasajero.viajeId}`, { token: pasajero.sesion.token }).catch(() => null);
      anotar(`Cancelar y aceptar: cancelar ${cancelacion.estado} ${cancelacion.resumen}, aceptar ${aceptacion.estado} ${aceptacion.resumen}, estado final ${final?.estado ?? '?'}.`);
    });
  }

  function alternarApp(chofer) {
    chofer.abierta = !chofer.abierta;
  }

  async function refrescarOfertas() {
    for (const chofer of choferes.filter((candidato) => candidato.abierta && candidato.sesion)) {
      const respuesta = await pedir('trips', 'GET', '/choferes/yo/ofertas', { token: chofer.sesion.token }).catch(() => null);
      if (respuesta) chofer.ofertas = respuesta.items;
    }
  }

  async function mantenerUbicaciones() {
    for (const chofer of choferes.filter((candidato) => candidato.abierta && candidato.sesion)) {
      await pedir('location', 'POST', '/ubicaciones', { token: chofer.sesion.token, cuerpo: chofer.posicion }).catch(() => null);
    }
  }

  temporizadores = [setInterval(refrescarOfertas, REFRESCO_MS), setInterval(mantenerUbicaciones, UBICACION_MS)];

  onBeforeUnmount(() => {
    temporizadores.forEach(clearInterval);
    seguidor?.detener();
  });

  const terminado = () => esTerminal(pasajero.linea.at(-1)?.estado ?? '');

  return {
    pasajero, choferes, resultados, preparado, ocupado, error, terminado,
    preparar, pedirViaje, aceptar, aceptarALaVez, cancelarViaje, cancelarYAceptar, alternarApp,
  };
}
