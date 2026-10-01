import { esquemaConfig } from './config.js';
import { componer } from './composicion.js';

const config = esquemaConfig.parse(process.env);
const { app } = componer();
app.listen(config.puerto);
