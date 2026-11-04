const coincide = (patron, clave) => new RegExp(`^${patron.replace(/:[^/\s]+/g, '[^/]+')}$`).test(clave);

// Cada clave es "MÉTODO /ruta" sin la query y admite segmentos ":id". El valor puede ser el dato, un Error (se lanza) o una función que lo calcula.
export function simularRutas(pedir, respuestas) {
  pedir.mockImplementation(async (servicio, metodo, ruta, opciones) => {
    const clave = `${metodo} ${ruta.split('?')[0]}`;
    const entrada = Object.entries(respuestas).find(([patron]) => coincide(patron, clave));
    if (!entrada) throw new Error(`Ruta sin simular: ${clave}`);
    const [, respuesta] = entrada;
    const valor = typeof respuesta === 'function' ? await respuesta({ servicio, ruta, opciones }) : respuesta;
    if (valor instanceof Error) throw valor;
    return valor;
  });
}

export const llamadasA = (pedir, metodo, rutaSinQuery) => pedir.mock.calls.filter(
  ([, metodoLlamado, ruta]) => metodoLlamado === metodo && ruta.split('?')[0] === rutaSinQuery,
);
