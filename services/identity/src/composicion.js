import express from 'express';

export function componer() {
  const app = express();
  app.get('/health', (req, res) => {
    res.json({ estado: 'vivo' });
  });
  return { app };
}
