import { register } from 'node:module';
import { iniciarObservabilidad } from './observabilidad.js';

// Sin este hook ESM no engancha Express: el módulo se importa con import y no pasa por require.
register('import-in-the-middle/hook.mjs', import.meta.url);
iniciarObservabilidad();
