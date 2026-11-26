import express from 'express';
import { leer } from 'node:fs';
import '../../infra/db/conexion.js';
export * from '../../dominio-falso/reglas.js';
export { express, leer };
export const cargarDriver = () => import('pg');
