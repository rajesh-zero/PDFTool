import { Router } from 'express';

export function createHealthRouter({ healthCheck }) {
  const router = Router();

  router.get('/', async (_req, res) => {
    try {
      await healthCheck();
      return res.json({ status: 'ok', database: 'connected' });
    } catch {
      return res.status(503).json({ status: 'error', database: 'disconnected' });
    }
  });

  return router;
}
