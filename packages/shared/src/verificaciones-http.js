import assert from 'node:assert/strict';

// Comprobaciones que tiene que pasar cualquier servicio de Rumbo ya armado (no solo `shared` aislado): cada servicio las
// corre contra su app real para probar que `aplicarSeguridadBase`, el manejador de errores y `/metricas` quedaron conectados.
const FUGAS_INTERNAS = [
  /\bat\s+\S+\s+\(.*\.js/,
  /node_modules/,
  /\.js:\d+/,
  /\bstack\b/i,
  /relation "/i,
  /SyntaxError/,
  /Unexpected token/,
  /\bSELECT\b|\bINSERT\b|\bUPDATE\b/,
];

export function sinDetallesInternos(texto, etiqueta) {
  for (const fuga of FUGAS_INTERNAS) assert.ok(!fuga.test(texto), `${etiqueta}: la respuesta filtra ${fuga}`);
}

async function enviarJson(url, ruta, cuerpo) {
  const respuesta = await fetch(`${url}${ruta}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: cuerpo });
  const texto = await respuesta.text();
  return { estado: respuesta.status, texto, cuerpo: JSON.parse(texto) };
}

// `contexto()` devuelve { url, origenPermitido, rutaConCuerpo, claveInterna } cuando el servicio ya está levantado.
export const comprobacionesDeEndurecimiento = [
  {
    nombre: 'las respuestas traen las cabeceras de helmet y no anuncian el framework',
    async ejecutar({ url }) {
      const respuesta = await fetch(`${url}/health`);

      assert.equal(respuesta.headers.get('x-content-type-options'), 'nosniff');
      assert.ok(respuesta.headers.get('strict-transport-security'));
      assert.ok(respuesta.headers.get('x-frame-options'));
      assert.ok(respuesta.headers.get('content-security-policy'));
      assert.equal(respuesta.headers.get('x-powered-by'), null);
    },
  },
  {
    nombre: 'CORS autoriza solo el origen de la lista y rechaza cualquier otro',
    async ejecutar({ url, origenPermitido }) {
      const permitido = await fetch(`${url}/health`, { headers: { Origin: origenPermitido } });
      const ajeno = await fetch(`${url}/health`, { headers: { Origin: 'http://atacante.test' } });
      const previo = await fetch(`${url}/health`, {
        method: 'OPTIONS',
        headers: { Origin: 'http://atacante.test', 'Access-Control-Request-Method': 'POST' },
      });

      assert.equal(permitido.headers.get('access-control-allow-origin'), origenPermitido);
      assert.equal(ajeno.headers.get('access-control-allow-origin'), null);
      assert.equal(previo.headers.get('access-control-allow-origin'), null);
    },
  },
  {
    nombre: 'un JSON inválido responde 400 sin el mensaje del parser ni la pila',
    async ejecutar({ url, rutaConCuerpo }) {
      const respuesta = await enviarJson(url, rutaConCuerpo, '{ "mal": ');

      assert.equal(respuesta.estado, 400);
      assert.equal(respuesta.cuerpo.error.codigo, 'VALIDACION_FALLIDA');
      sinDetallesInternos(respuesta.texto, 'JSON inválido');
    },
  },
  {
    nombre: 'un cuerpo de 200 kb responde 413 sin detalles internos',
    async ejecutar({ url, rutaConCuerpo }) {
      const respuesta = await enviarJson(url, rutaConCuerpo, JSON.stringify({ relleno: 'x'.repeat(200 * 1024) }));

      assert.equal(respuesta.estado, 413);
      assert.equal(respuesta.cuerpo.error.codigo, 'CUERPO_DEMASIADO_GRANDE');
      sinDetallesInternos(respuesta.texto, 'cuerpo grande');
    },
  },
  {
    nombre: 'una ruta que no existe responde 404 con el formato único y sin detalles internos',
    async ejecutar({ url }) {
      const respuesta = await fetch(`${url}/no-existe/${'../'.repeat(3)}etc/passwd`);
      const texto = await respuesta.text();

      assert.equal(respuesta.status, 404);
      assert.equal(JSON.parse(texto).error.codigo, 'NO_ENCONTRADO');
      sinDetallesInternos(texto, 'ruta inexistente');
    },
  },
  {
    nombre: '/metricas sin clave interna, con una equivocada o con un JWT en su lugar responde 401; con la clave responde 200',
    async ejecutar({ url, claveInterna }) {
      const llamar = (encabezados) => fetch(`${url}/metricas`, { headers: encabezados });

      for (const encabezados of [{}, { 'X-Internal-Key': 'clave-equivocada-0000000' }, { Authorization: 'Bearer abc.def.ghi' }]) {
        const respuesta = await llamar(encabezados);
        assert.equal(respuesta.status, 401, JSON.stringify(encabezados));
        assert.equal((await respuesta.json()).error.codigo, 'NO_AUTENTICADO');
      }
      const autorizada = await llamar({ 'X-Internal-Key': claveInterna });
      assert.equal(autorizada.status, 200);
      assert.ok('lagEventLoopMs' in (await autorizada.json()));
    },
  },
];

export function rutasDeLaApp(pila, acumuladas = []) {
  for (const capa of pila) {
    if (capa.route) for (const metodo of Object.keys(capa.route.methods)) acumuladas.push(`${metodo.toUpperCase()} ${capa.route.path}`);
    else if (capa.handle?.stack) rutasDeLaApp(capa.handle.stack, acumuladas);
  }
  return acumuladas;
}

export const cargasDeContaminacion = [
  { nombre: '__proto__ en la raíz', cuerpo: '{"__proto__":{"esAdmin":true}}' },
  { nombre: '__proto__ anidado', cuerpo: '{"origen":{"__proto__":{"esAdmin":true}},"destino":{"__proto__":{"esAdmin":true}}}' },
  { nombre: 'constructor.prototype en la raíz', cuerpo: '{"constructor":{"prototype":{"esAdmin":true}}}' },
  { nombre: 'constructor.prototype anidado', cuerpo: '{"origen":{"constructor":{"prototype":{"esAdmin":true}}}}' },
];

export function rutasDocumentadas(markdown, secciones) {
  const titulos = [...markdown.matchAll(/^## .*$/gm)];
  const filas = /^\| `(GET|POST|PUT|PATCH|DELETE) (\S+)` \|/gm;
  return secciones.flatMap((numero) => {
    const inicio = titulos.findIndex((titulo) => titulo[0].startsWith(`## ${numero}. `));
    const desde = titulos[inicio].index;
    const hasta = titulos[inicio + 1]?.index ?? markdown.length;
    return [...markdown.slice(desde, hasta).matchAll(filas)].map(([, metodo, ruta]) => `${metodo} ${ruta}`);
  });
}
