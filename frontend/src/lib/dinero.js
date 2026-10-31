const IMPORTE = /^(\d+)(?:[.,](\d{1,2}))?$/;
const DECIMAL = /^(\d+)(?:[.,](\d{1,3}))?$/;

// El dinero viaja siempre en centavos enteros: la pantalla muestra pesos y convierte al enviar.
export function centavosAPesos(centavos) {
  return (centavos / 100).toFixed(2);
}

// Se lee el texto tal cual, sin pasar por decimales de coma flotante: "1.005" no es un importe válido.
export function pesosACentavos(texto) {
  const partes = IMPORTE.exec(String(texto).trim());
  if (!partes) return null;
  return Number(partes[1]) * 100 + Number((partes[2] ?? '').padEnd(2, '0'));
}

export function metrosAKilometros(metros) {
  return String(metros / 1000);
}

export function kilometrosAMetros(texto) {
  const partes = DECIMAL.exec(String(texto).trim());
  if (!partes) return null;
  const metros = Number(partes[1]) * 1000 + Number((partes[2] ?? '').padEnd(3, '0'));
  return metros > 0 ? metros : null;
}
