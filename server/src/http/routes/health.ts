import { Router } from 'express';

/** live: process is up (restart if not). ready: dependencies reachable (route traffic if so). */
export function healthRouter(checkDependencies: () => Promise<void>): Router {
  const router = Router();

  router.get('/live', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/ready', async (_req, res) => {
    try {
      await checkDependencies();
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'unavailable' });
    }
  });

  return router;
}
