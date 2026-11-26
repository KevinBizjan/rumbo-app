const SERVICIOS = ['identity', 'trips', 'location'];
const RUTAS_INTERNAS = [
  '/api/identity/metricas',
  '/api/trips/metricas',
  '/api/trips/interno/candidatos',
  '/api/location/interno/candidatos',
];

const correcto = (detalle) => ({ ok: true, detalle });
const fallido = (detalle) => ({ ok: false, detalle });

async function estadoEsperado(pedir, ruta, esperado) {
  const { estado } = await pedir(ruta);
  return estado === esperado ? correcto(`${ruta} responde ${estado}`) : fallido(`${ruta} respondió ${estado} y se esperaba ${esperado}`);
}

async function elFrontCarga(pedir) {
  const { estado, texto } = await pedir('/');
  if (estado !== 200) return fallido(`/ respondió ${estado}`);
  return texto.includes('id="app"') ? correcto('el front carga') : fallido('/ responde pero no es la app');
}

async function laConfiguracionDelFront(pedir, sinDemo) {
  const { estado, texto } = await pedir('/config-entorno.js');
  if (estado !== 200) return fallido(`/config-entorno.js respondió ${estado}`);
  if (!texto.includes('__RUMBO__')) return fallido('/config-entorno.js no trae la configuración');
  if (sinDemo && !texto.includes('modoDemo: false')) return fallido('el front muestra las demos y este entorno no debería');
  return correcto(sinDemo ? 'las demos están apagadas' : 'la configuración del front está');
}

async function lasCabecerasDeSeguridad(pedir) {
  const { encabezados } = await pedir('/api/identity/health');
  if (encabezados.get('x-content-type-options') !== 'nosniff') return fallido('falta X-Content-Type-Options: nosniff');
  if (encabezados.get('x-powered-by')) return fallido('la API revela X-Powered-By');
  return correcto('la API manda las cabeceras de seguridad y no revela Express');
}

async function elLoginYLaZona(pedir, usuario, clave) {
  const login = await pedir('/api/identity/auth/login', { metodo: 'POST', cuerpo: { email: usuario, password: clave } });
  if (login.estado !== 200) return fallido(`el login de ${usuario} respondió ${login.estado}`);
  const { token } = JSON.parse(login.texto);
  const zonas = await pedir('/api/trips/zonas', { token });
  if (zonas.estado !== 200) return fallido(`/api/trips/zonas respondió ${zonas.estado} con un token de identity`);
  const { items } = JSON.parse(zonas.texto);
  return items.length > 0 ? correcto(`login y ${items.length} zona(s): identity, trips y las bases se hablan`) : fallido('no hay zonas cargadas');
}

export function crearVerificaciones({ usuario, clave, sinDemo = false }) {
  const verificaciones = [
    { nombre: 'El front carga', ejecutar: (pedir) => elFrontCarga(pedir) },
    { nombre: 'Configuración del front', ejecutar: (pedir) => laConfiguracionDelFront(pedir, sinDemo) },
    ...SERVICIOS.flatMap((servicio) => ['health', 'ready'].map((comprobacion) => ({
      nombre: `${servicio} /${comprobacion}`,
      ejecutar: (pedir) => estadoEsperado(pedir, `/api/${servicio}/${comprobacion}`, 200),
    }))),
    ...RUTAS_INTERNAS.map((ruta) => ({ nombre: `El proxy no publica ${ruta}`, ejecutar: (pedir) => estadoEsperado(pedir, ruta, 404) })),
    { nombre: 'Cabeceras de seguridad de la API', ejecutar: (pedir) => lasCabecerasDeSeguridad(pedir) },
  ];
  if (usuario) verificaciones.push({ nombre: 'Login y consulta entre servicios', ejecutar: (pedir) => elLoginYLaZona(pedir, usuario, clave) });
  return verificaciones;
}

export async function ejecutarVerificaciones(verificaciones, pedir) {
  const resultados = [];
  for (const verificacion of verificaciones) {
    try {
      resultados.push({ nombre: verificacion.nombre, ...(await verificacion.ejecutar(pedir)) });
    } catch (error) {
      resultados.push({ nombre: verificacion.nombre, ok: false, detalle: `no se pudo comprobar: ${error.message}` });
    }
  }
  return resultados;
}

export function resumir(resultados) {
  const fallas = resultados.filter((resultado) => !resultado.ok).length;
  const lineas = resultados.map((resultado) => `${resultado.ok ? '[ok]    ' : '[falla] '}${resultado.nombre}: ${resultado.detalle}`);
  const final = fallas === 0 ? 'Todo responde.' : `${fallas} comprobación(es) fallaron.`;
  return { lineas, final, fallas };
}
