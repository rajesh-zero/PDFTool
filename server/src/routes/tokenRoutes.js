import { Router } from 'express';

export function createTokenRouter({ apiTokenService, authMiddleware }) {
  const router = Router();

  router.use(authMiddleware.requireSessionAuth);

  router.get('/', async (req, res, next) => {
    try {
      const tokens = await apiTokenService.listTokens(req.auth.userId);
      return res.json({ tokens });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const { token, plaintext } = await apiTokenService.createToken(
        req.auth.userId,
        req.body?.name
      );
      return res.status(201).json({ token, plaintext });
    } catch (err) {
      return next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      await apiTokenService.revokeToken(req.auth.userId, req.params.id);
      return res.json({ ok: true });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
