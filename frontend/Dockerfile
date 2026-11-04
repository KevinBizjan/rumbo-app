# Se construye desde la raíz del repositorio: docker build -f frontend/Dockerfile .
FROM node:22-slim AS construccion
WORKDIR /app
COPY . .
RUN npm ci
# Rutas relativas: el proxy publica el front y los tres servicios bajo un mismo origen, sin CORS.
ARG VITE_URL_IDENTITY=/api/identity
ARG VITE_URL_TRIPS=/api/trips
ARG VITE_URL_LOCATION=/api/location
RUN npm run build -w @rumbo/frontend

FROM nginx:1.28-alpine
COPY frontend/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY frontend/nginx/40-config-entorno.sh /docker-entrypoint.d/40-config-entorno.sh
RUN chmod +x /docker-entrypoint.d/40-config-entorno.sh
COPY --from=construccion /app/frontend/dist /usr/share/nginx/html
