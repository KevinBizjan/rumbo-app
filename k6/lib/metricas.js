import { Counter, Rate, Trend } from 'k6/metrics';

export const errores = new Rate('errores');
export const limitadas = new Counter('limitadas');
export const avanceEscalon = new Trend('avance_escalon');
export const carreraValida = new Rate('carrera_valida');
export const carreraDuracion = new Trend('carrera_duracion', true);
