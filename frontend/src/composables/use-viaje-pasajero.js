import { computed, onBeforeUnmount, ref } from 'vue';
import { mensajeAmable, nuevaClave, pedir } from '../lib/api.js';
import { esTerminal, seguirViaje } from '../lib/sse.js';

const ESTADOS_CON_CHOFER = new Set(['asignado', 'chofer_en_camino', 'en_curso']);

// Un viaje agendado todavía no empezó: se ve en "Mis viajes" y no ocupa la pantalla del viaje actual.
const esSeguible = (candidato) => !esTerminal(candidato.estado) && candidato.estado !== 'programado';

export function useViajePasajero(token) {
  const viaje = ref(null);
  const linea = ref([]);
  const estela = ref([]);
  const chofer = ref(null);
  const conexion = ref('');
  const estimacion = ref(null);
  const estimando = ref(false);
  const errorDeEstimacion = ref('');
  const cargando = ref(false);
  const error = ref('');
  let seguidor = null;
  let numeroDeEstimacion = 0;

  const activo = computed(() => viaje.value !== null && !esTerminal(viaje.value.estado));
  const posicionDelChofer = computed(() => estela.value.at(-1) ?? null);

  async function ejecutar(accion) {
    cargando.value = true;
    error.value = '';
    try {
      return await accion();
    } catch (falla) {
      error.value = mensajeAmable(falla);
      return undefined;
    } finally {
      cargando.value = false;
    }
  }

  async function estimar(puntos) {
    const numero = ++numeroDeEstimacion;
    estimando.value = true;
    errorDeEstimacion.value = '';
    try {
      const resultado = await pedir('trips', 'POST', '/viajes/estimacion', { token: token.value, cuerpo: puntos });
      if (numero === numeroDeEstimacion) estimacion.value = resultado;
    } catch (falla) {
      if (numero !== numeroDeEstimacion) return;
      estimacion.value = null;
      errorDeEstimacion.value = mensajeAmable(falla);
    } finally {
      if (numero === numeroDeEstimacion) estimando.value = false;
    }
  }

  function limpiarEstimacion() {
    numeroDeEstimacion += 1;
    estimacion.value = null;
    errorDeEstimacion.value = '';
    estimando.value = false;
  }

  function pedirViaje(puntos) {
    return ejecutar(async () => {
      const creado = await pedir('trips', 'POST', '/viajes', { token: token.value, cuerpo: puntos, clave: nuevaClave() });
      limpiarEstimacion();
      seguir(creado);
      return creado;
    });
  }

  function agendarViaje(puntos, programadoPara) {
    return ejecutar(async () => {
      const creado = await pedir('trips', 'POST', '/viajes/programados', {
        token: token.value, cuerpo: { ...puntos, programadoPara }, clave: nuevaClave(),
      });
      limpiarEstimacion();
      return creado;
    });
  }

  function cancelar(motivo = '') {
    return ejecutar(async () => {
      const cuerpo = motivo.trim() === '' ? {} : { motivo: motivo.trim() };
      await pedir('trips', 'POST', `/viajes/${viaje.value.id}/cancelar`, { token: token.value, cuerpo, clave: nuevaClave() });
    });
  }

  function descartar() {
    seguidor?.detener();
    seguidor = null;
    viaje.value = null;
    linea.value = [];
    estela.value = [];
    chofer.value = null;
    conexion.value = '';
    error.value = '';
  }

  function seguir(actual) {
    seguidor?.detener();
    viaje.value = actual;
    linea.value = [];
    estela.value = [];
    chofer.value = null;
    seguidor = seguirViaje({ viajeId: actual.id, token: token.value, alEstado, alPosicion, alConexion: (valor) => { conexion.value = valor; } });
  }

  async function actualizarSeguimiento(viajeId) {
    const seguimiento = await pedir('trips', 'GET', `/viajes/${viajeId}/seguimiento`, { token: token.value }).catch(() => null);
    chofer.value = seguimiento?.chofer ?? null;
    const posicion = seguimiento?.chofer?.posicion;
    if (posicion && estela.value.length === 0) estela.value = [{ lat: posicion.lat, lng: posicion.lng }];
  }

  async function alEstado(evento) {
    if (linea.value.at(-1)?.estado !== evento.estado) linea.value = [...linea.value, { estado: evento.estado, instante: new Date() }];
    viaje.value = await pedir('trips', 'GET', `/viajes/${evento.viajeId}`, { token: token.value }).catch(() => viaje.value);
    if (ESTADOS_CON_CHOFER.has(evento.estado)) await actualizarSeguimiento(evento.viajeId);
    if (esTerminal(evento.estado)) seguirElActivo(await listarViajes());
  }

  function alPosicion(posicion) {
    estela.value = [...estela.value, { lat: posicion.lat, lng: posicion.lng }];
  }

  async function listarViajes() {
    const pagina = await pedir('trips', 'GET', '/viajes?limite=10', { token: token.value }).catch(() => null);
    return pagina?.items;
  }

  function seguirElActivo(viajes) {
    const otro = viajes?.find(esSeguible);
    if (otro && otro.id !== viaje.value?.id) seguir(otro);
  }

  async function cargarActivo() {
    seguirElActivo(await listarViajes());
  }

  onBeforeUnmount(() => seguidor?.detener());

  return {
    viaje, linea, estela, chofer, conexion, estimacion, estimando, errorDeEstimacion, cargando, error, activo, posicionDelChofer,
    estimar, limpiarEstimacion, pedirViaje, agendarViaje, cancelar, descartar, cargarActivo,
  };
}
