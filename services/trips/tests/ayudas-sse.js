import { esperarHasta } from './ayudas.js';

function leerBloque(bloque) {
  if (bloque.startsWith(':')) return { comentario: bloque.slice(1).trim() };
  const evento = {};
  for (const linea of bloque.split('\n')) {
    const [campo, ...resto] = linea.split(': ');
    const valor = resto.join(': ');
    if (campo === 'event') evento.tipo = valor;
    if (campo === 'id') evento.id = valor;
    if (campo === 'data') evento.datos = JSON.parse(valor);
  }
  return evento;
}

// Cliente SSE mínimo con fetch, como lo usa el front (EventSource no permite mandar Authorization).
export async function conectarStream(url, ruta, token, { encabezados = {} } = {}) {
  const controlador = new AbortController();
  const respuesta = await fetch(`${url}${ruta}`, {
    headers: { Authorization: `Bearer ${token}`, ...encabezados },
    signal: controlador.signal,
  });
  const eventos = [];
  let terminado = false;
  let texto = '';

  const lectura = (async () => {
    try {
      if (!respuesta.headers.get('content-type')?.startsWith('text/event-stream')) {
        texto = await respuesta.text();
        return;
      }
      const lector = respuesta.body.getReader();
      const decodificador = new TextDecoder();
      let pendiente = '';
      for (;;) {
        const { done, value } = await lector.read();
        if (done) break;
        pendiente += decodificador.decode(value, { stream: true });
        let corte;
        while ((corte = pendiente.indexOf('\n\n')) >= 0) {
          eventos.push(leerBloque(pendiente.slice(0, corte)));
          pendiente = pendiente.slice(corte + 2);
        }
      }
    } catch (error) {
      if (error.name !== 'AbortError') throw error;
    }
  })().finally(() => {
    terminado = true;
  });

  return {
    estado: respuesta.status,
    encabezados: respuesta.headers,
    cuerpo: async () => {
      await lectura;
      return texto ? JSON.parse(texto) : null;
    },
    eventos,
    estados: () => eventos.filter((evento) => evento.tipo === 'estado').map((evento) => evento.datos),
    posiciones: () => eventos.filter((evento) => evento.tipo === 'posicion').map((evento) => evento.datos),
    esperar: (condicion, opciones) => esperarHasta(() => condicion(eventos), opciones),
    esperarCierre: (opciones) => esperarHasta(() => terminado, opciones),
    estaCerrado: () => terminado,
    async cerrar() {
      controlador.abort();
      await lectura;
    },
  };
}
