#!/bin/sh
# Actualiza el despliegue a una versión. Se corre en el servidor, dentro de la carpeta del despliegue:
#   ./actualizar.sh <tag> [--datos-de-prueba]
# Orden: baja las imágenes, migra las bases con la versión nueva, recién entonces reemplaza los servicios y
# comprueba que respondan. Si cualquier paso falla vuelve a la versión anterior.
set -eu

cd "$(dirname "$0")"

tag="${1:?Falta el tag a desplegar. Uso: ./actualizar.sh <tag> [--datos-de-prueba]}"
datos_de_prueba="no"
[ "${2:-}" = "--datos-de-prueba" ] && datos_de_prueba="si"

[ -f .env ] || { echo "Falta el archivo .env en $(pwd)" >&2; exit 1; }

anterior=$(grep '^TAG=' .env | cut -d= -f2- || true)
terminado="no"

fijar_tag() {
  if grep -q '^TAG=' .env; then
    sed -i "s|^TAG=.*|TAG=$1|" .env
  else
    printf 'TAG=%s\n' "$1" >> .env
  fi
}

# Corre al salir por cualquier camino: con set -e, un fallo en cualquier comando termina el script y llega acá.
revertir() {
  [ "$terminado" = "si" ] && return 0
  echo "La versión $tag falló: se vuelve a ${anterior:-ninguna}." >&2
  if [ -n "$anterior" ]; then
    fijar_tag "$anterior"
    docker compose up -d --remove-orphans --wait || true
  fi
}
trap 'estado=$?; revertir; exit $estado' EXIT

fijar_tag "$tag"

docker compose pull
docker compose up -d --wait postgres redis

# Las migraciones solo agregan: la versión anterior sigue funcionando con el esquema nuevo si hay que volver atrás.
for servicio in identity trips location; do
  docker compose run --rm --no-deps "$servicio" node "services/$servicio/scripts/migrar.js"
done

if [ "$datos_de_prueba" = "si" ]; then
  for servicio in identity trips; do
    docker compose run --rm --no-deps "$servicio" node "services/$servicio/scripts/seed.js"
  done
fi

docker compose up -d --remove-orphans --wait
for servicio in identity:3001 trips:3002 location:3003; do
  docker compose exec -T proxy wget -q -O /dev/null "http://${servicio%%:*}:${servicio##*:}/ready"
done

terminado="si"
docker image prune -f > /dev/null
echo "Desplegado: $tag"
