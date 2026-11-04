#!/bin/sh
# Escribe la configuración de ejecución del front a partir de las variables del contenedor.
set -eu

case "${MODO_DEMO:-false}" in
  true|false) modo_demo="${MODO_DEMO:-false}" ;;
  *) echo "MODO_DEMO tiene que ser true o false" >&2; exit 1 ;;
esac

url_grafana=$(printf '%s' "${URL_GRAFANA:-}" | tr -cd 'A-Za-z0-9:/._?=&%#@~+-')

# Sin definir usa OpenStreetMap; definida y vacía apaga el mapa base y queda la cuadrícula.
url_teselas="${URL_TESELAS-https://tile.openstreetmap.org}"
if [ -n "$url_teselas" ] && ! printf '%s' "$url_teselas" | grep -Eq '^https://[A-Za-z0-9.-]+$'; then
  echo "URL_TESELAS tiene que ser https://<servidor> o estar vacía" >&2
  exit 1
fi

# El navegador solo puede pedir imágenes al propio sitio y al servidor de teselas configurado.
origenes_de_imagenes="'self' data:"
[ -n "$url_teselas" ] && origenes_de_imagenes="$origenes_de_imagenes $url_teselas"
politica="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src $origenes_de_imagenes; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
printf 'add_header Content-Security-Policy "%s" always;\n' "$politica" > /etc/nginx/politica-csp.conf

printf 'window.__RUMBO__ = { modoDemo: %s, urlGrafana: "%s", urlTeselas: "%s" };\n' "$modo_demo" "$url_grafana" "$url_teselas" > /usr/share/nginx/html/config-entorno.js
