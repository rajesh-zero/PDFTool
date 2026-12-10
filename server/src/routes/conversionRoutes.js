import { Router } from 'express';

export function createConversionRouter({ conversionService, authMiddleware }) {
  const router = Router();

  router.use(authMiddleware.requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const entries = await conversionService.listConversions(req.auth.userId, req.query.limit);
      return res.json({ entries });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const entry = await conversionService.logConversion(req.auth.userId, req.body || {});
      return res.status(201).json({ entry });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/export', async (req, res, next) => {
    try {
      const csv = await conversionService.exportCsv(req.auth.userId);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="pdf-lite-history.csv"');
      return res.send(csv);
    } catch (err) {
      return next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      await conversionService.deleteConversion(req.auth.userId, req.params.id);
      return res.json({ ok: true });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
