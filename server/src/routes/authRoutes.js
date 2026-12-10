import { Router } from 'express';
import {
  SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  clearSessionCookieOptions,
} from '../utils/cookies.js';

export function createAuthRouter({ env, authService, authMiddleware, authRateLimiter }) {
  const router = Router();

  router.get('/config', (_req, res) => {
    return res.json({ allowRegistration: env.allowRegistration });
  });

  router.post('/register', authRateLimiter, async (req, res, next) => {
    try {
      const { user, token } = await authService.register(req.body || {});
      res.cookie(SESSION_COOKIE_NAME, token, buildSessionCookieOptions(env.cookieSecure));
      return res.status(201).json({ user });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/login', authRateLimiter, async (req, res, next) => {
    try {
      const { user, token } = await authService.login(req.body || {});
      res.cookie(SESSION_COOKIE_NAME, token, buildSessionCookieOptions(env.cookieSecure));
      return res.json({ user });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE_NAME, clearSessionCookieOptions(env.cookieSecure));
    return res.json({ ok: true });
  });

  router.get('/me', authMiddleware.requireAuth, async (req, res, next) => {
    try {
      const user = await authService.getCurrentUser(req.auth.userId);
      return res.json({ user, authMethod: req.auth.authMethod });
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/preferences', authMiddleware.requireAuth, async (req, res, next) => {
    try {
      const user = await authService.updatePreferences(req.auth.userId, req.body || {});
      return res.json({ user });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/password', authMiddleware.requireSessionAuth, async (req, res, next) => {
    try {
      await authService.changePassword(req.auth.userId, req.body || {});
      return res.json({ ok: true });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
