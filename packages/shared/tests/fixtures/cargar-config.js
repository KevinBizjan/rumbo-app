import { esquemaDePrueba } from './esquema-de-prueba.js';
import { cargarConfig } from '../../src/config.js';

cargarConfig(esquemaDePrueba, process.env);
