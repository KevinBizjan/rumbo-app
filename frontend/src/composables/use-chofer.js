import { computed, onBeforeUnmount, ref } from 'vue';
import { ErrorApi, mensajeAmable, nuevaClave, pedir } from '../lib/api.js';
import { acercar } from '../lib/geo.js';

const ESTADOS_ACTIVOS = new Set(['asignado', 'chofer_en_camino', 'en_curso']);
const REFRESCO_MS = 2000;
const ENVIO_MS = 2000;
const FRACCION_POR_ENVIO = 0.15;

export function useChofer(token) {
  const perfil = ref(null);
  const cargado = ref(false);
  const ofertas = ref([]);
  const viaje = ref(null);
  const posicion = ref(null);
  const ultimoEnvio = ref(null);
  const comprobante = ref(null);
  const cargando = ref(false);
  const error = ref('');
  let temporizadorDeRefresco = null;
  let temporizadorDeEnvio = null;

  const sinPerfil = computed(() => cargado.value && perfil.value === null);
  const habilitado = computed(() => perfil.value?.habilitado === true);
  const disponible = computed(() => perfil.value?.disponible === true);
  const destinoDelMovimiento = computed(() => {
    if (!viaje.value) return null;
    return viaje.value.estado === 'en_curso' ? viaje.value.destino : viaje.value.origen;
  });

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

  async function cargarPerfil() {
    try {
      perfil.value = await pedir('trips', 'GET', '/choferes/yo', { token: token.value });
    } catch (falla) {
      if (!(falla instanceof ErrorApi) || falla.estado !== 404) error.value = mensajeAmable(falla);
      perfil.value = null;
    }
    cargado.value = true;
  }

  function guardarPerfil(datos) {
    return ejecutar(async () => {
      perfil.value = await pedir('trips', 'PUT', '/choferes/yo/perfil', { token: token.value, cuerpo: datos });
    });
  }

  function cambiarDisponibilidad(valor) {
    return ejecutar(async () => {
      perfil.value = await pedir('trips', 'PUT', '/choferes/yo/disponibilidad', { token: token.value, cuerpo: { disponible: valor } });
      if (valor) await enviar();
    });
  }

  async function enviar() {
    if (!posicion.value) return;
    const enviada = await pedir('location', 'POST', '/ubicaciones', { token: token.value, cuerpo: posicion.value }).then(() => true, () => false);
    if (enviada) ultimoEnvio.value = Date.now();
  }

  function elegirPosicion(punto) {
    posicion.value = { lat: punto.lat, lng: punto.lng };
    return enviar();
  }

  function fijarPosicionInicial(punto) {
    if (!posicion.value) posicion.value = { lat: punto.lat, lng: punto.lng };
  }

  async function refrescar() {
    const [respuestaOfertas, respuestaViajes] = await Promise.all([
      pedir('trips', 'GET', '/choferes/yo/ofertas', { token: token.value }).catch(() => null),
      pedir('trips', 'GET', '/viajes?limite=10', { token: token.value }).catch(() => null),
    ]);
    if (respuestaOfertas) ofertas.value = respuestaOfertas.items;
    if (respuestaViajes) viaje.value = respuestaViajes.items.find((candidato) => ESTADOS_ACTIVOS.has(candidato.estado)) ?? null;
  }

  async function tickDeEnvio() {
    if (!posicion.value || (!disponible.value && !viaje.value)) return;
    if (destinoDelMovimiento.value) posicion.value = acercar(posicion.value, destinoDelMovimiento.value, FRACCION_POR_ENVIO);
    await enviar();
  }

  function aceptar(viajeId) {
    return ejecutar(async () => {
      await pedir('trips', 'POST', `/viajes/${viajeId}/aceptar`, { token: token.value, clave: nuevaClave() });
      comprobante.value = null;
      await refrescar();
    });
  }

  function avanzar(ruta, { conClave = false, cuerpo } = {}) {
    return ejecutar(async () => {
      const actualizado = await pedir('trips', 'POST', `/viajes/${viaje.value.id}/${ruta}`, {
        token: token.value, cuerpo, clave: conClave ? nuevaClave() : undefined,
      });
      await refrescar();
      return actualizado;
    });
  }

  const marcarEnCamino = () => avanzar('en-camino');
  const iniciar = () => avanzar('iniciar');
  const cancelar = (motivo) => avanzar('cancelar', { conClave: true, cuerpo: { motivo: motivo.trim() } });

  async function finalizar() {
    const finalizado = await avanzar('finalizar', { conClave: true });
    if (finalizado) comprobante.value = finalizado;
  }

  async function iniciarSesion() {
    await cargarPerfil();
    await refrescar();
    temporizadorDeRefresco = setInterval(refrescar, REFRESCO_MS);
    temporizadorDeEnvio = setInterval(tickDeEnvio, ENVIO_MS);
  }

  function detener() {
    clearInterval(temporizadorDeRefresco);
    clearInterval(temporizadorDeEnvio);
  }

  onBeforeUnmount(detener);

  return {
    perfil, cargado, sinPerfil, habilitado, disponible, ofertas, viaje, posicion, ultimoEnvio, comprobante, cargando, error,
    iniciarSesion, guardarPerfil, cambiarDisponibilidad, elegirPosicion, fijarPosicionInicial, aceptar, marcarEnCamino, iniciar, finalizar, cancelar,
  };
}
