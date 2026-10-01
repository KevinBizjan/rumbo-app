import http from 'node:http';

export function crearServidor({ app, puerto, alCerrar, timeoutMs, logger, salir = process.exit }) {
  const servidor = http.createServer(app);
  servidor.on('request', (req, res) => {
    // Sin esto, server.close() espera a que venza el keep-alive de cada conexión ya atendida.
    res.on('finish', () => {
      if (app.locals.apagando) servidor.closeIdleConnections();
    });
  });
  const manejadoresDelProceso = {
    SIGTERM: () => detener(),
    SIGINT: () => detener(),
    unhandledRejection: (error) => fallaFatal('Promesa rechazada sin capturar', error),
    uncaughtException: (error) => fallaFatal('Excepción sin capturar', error),
  };
  let apagado;
  let terminado = false;

  async function iniciar() {
    await new Promise((resolve, reject) => {
      servidor.once('error', reject);
      servidor.listen(puerto, resolve);
    });
    for (const [evento, manejador] of Object.entries(manejadoresDelProceso)) process.on(evento, manejador);
    const puertoAsignado = servidor.address().port;
    logger.info('Servidor escuchando', { puerto: puertoAsignado });
    return puertoAsignado;
  }

  function detener(codigo = 0) {
    apagado ??= apagar(codigo);
    return apagado;
  }

  function fallaFatal(mensaje, error) {
    logger.error(mensaje, { error });
    detener(1);
  }

  async function apagar(codigo) {
    logger.info('Apagado iniciado', { codigo });
    const limite = setTimeout(() => {
      logger.error('El apagado superó el tiempo límite', { timeoutMs });
      terminar(1);
    }, timeoutMs);
    app.locals.apagando = true;
    const cerrado = new Promise((resolve) => servidor.close(resolve));
    for (const stream of app.locals.streams ?? []) stream.end();
    try {
      await cerrado;
      await alCerrar();
    } catch (error) {
      logger.error('Falló el apagado', { error });
      codigo = 1;
    }
    clearTimeout(limite);
    terminar(codigo);
  }

  function terminar(codigo) {
    if (terminado) return;
    terminado = true;
    for (const [evento, manejador] of Object.entries(manejadoresDelProceso)) process.off(evento, manejador);
    logger.info('Proceso terminado', { codigo });
    salir(codigo);
  }

  return { iniciar, detener };
}

export function registrarStream(res) {
  const streams = (res.app.locals.streams ??= new Set());
  streams.add(res);
  res.on('close', () => streams.delete(res));
}
