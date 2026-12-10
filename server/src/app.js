import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import {
  createHelmetMiddleware,
  createApiRateLimiter,
  createAuthRateLimiter,
} from './middleware/security.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createUserRepository } from './repositories/userRepository.js';
import { createApiTokenRepository } from './repositories/apiTokenRepository.js';
import { createConversionRepository } from './repositories/conversionRepository.js';
import { createAuthService } from './services/authService.js';
import { createApiTokenService } from './services/apiTokenService.js';
import { createConversionService } from './services/conversionService.js';
import { createHealthRouter } from './routes/healthRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createTokenRouter } from './routes/tokenRoutes.js';
import { createConversionRouter } from './routes/conversionRoutes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CLIENT_DIST = path.resolve(__dirname, '../../client/dist');

export function createApp({
  env,
  pool = null,
  repositories = null,
  healthCheck = null,
  clientDistPath = DEFAULT_CLIENT_DIST,
  rateLimiters = null,
}) {
  const app = express();
  app.set('trust proxy', 1);

  const userRepository = repositories?.userRepository || createUserRepository(pool);
  const apiTokenRepository = repositories?.apiTokenRepository || createApiTokenRepository(pool);
  const conversionRepository =
    repositories?.conversionRepository || createConversionRepository(pool);

  const authService = createAuthService({ env, userRepository, apiTokenRepository });
  const apiTokenService = createApiTokenService({ apiTokenRepository });
  const conversionService = createConversionService({ conversionRepository });

  const authMiddleware = createAuthMiddleware(authService);
  const apiRateLimiter = rateLimiters?.apiRateLimiter || createApiRateLimiter();
  const authRateLimiter = rateLimiters?.authRateLimiter || createAuthRateLimiter();

  const dbHealthCheck =
    healthCheck ||
    (async () => {
      await pool.query('SELECT 1');
    });

  app.use(createHelmetMiddleware(env));
  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());

  app.use('/api', apiRateLimiter);
  app.use('/api', authMiddleware.attachAuth);

  app.use('/api/health', createHealthRouter({ healthCheck: dbHealthCheck }));
  app.use(
    '/api/auth',
    createAuthRouter({ env, authService, authMiddleware, authRateLimiter })
  );
  app.use('/api/tokens', createTokenRouter({ apiTokenService, authMiddleware }));
  app.use('/api/conversions', createConversionRouter({ conversionService, authMiddleware }));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found', code: 'NOT_FOUND' });
  });

  if (fs.existsSync(clientDistPath)) {
    app.use(express.static(clientDistPath, { index: false }));
    app.get('*', (_req, res, next) => {
      const indexFile = path.join(clientDistPath, 'index.html');
      if (!fs.existsSync(indexFile)) {
        return next();
      }
      return res.sendFile(indexFile);
    });
  }

  app.use(errorHandler);
  return app;
}
