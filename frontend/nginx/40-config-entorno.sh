#!/bin/sh
# Escribe la configuración de ejecución del front a partir de las variables del contenedor.
set -eu

case "${MODO_DEMO:-false}" in
  true|false) modo_demo="${MODO_DEMO:-false}" ;;
  *) echo "MODO_DEMO tiene que ser true o false" >&2; exit 1 ;;
esac

url_grafana=$(printf '%s' "${URL_GRAFANA:-}" | tr -cd 'A-Za-z0-9:/._?=&%#@~+-')

printf 'window.__RUMBO__ = { modoDemo: %s, urlGrafana: "%s" };\n' "$modo_demo" "$url_grafana" > /usr/share/nginx/html/config-entorno.js
