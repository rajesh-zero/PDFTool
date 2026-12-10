import { SESSION_COOKIE_NAME } from '../utils/cookies.js';
import { AppError } from '../utils/errors.js';

function extractApiKey(req) {
  const headerKey = req.get('x-api-key');
  if (headerKey) {
    return headerKey.trim();
  }
  const authHeader = req.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export function createAuthMiddleware(authService) {
  async function attachAuth(req, _res, next) {
    try {
      const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
      if (cookieToken) {
        try {
          const userId = authService.verifySessionToken(cookieToken);
          req.auth = { userId, authMethod: 'session' };
          return next();
        } catch {
          // Fall through to check API key if cookie is invalid or expired
        }
      }

      const rawApiKey = extractApiKey(req);
      if (rawApiKey) {
        const verified = await authService.authenticateApiKey(rawApiKey);
        if (verified) {
          req.auth = {
            userId: verified.userId,
            authMethod: 'api_key',
            tokenId: verified.tokenId,
          };
        }
      }

      return next();
    } catch (err) {
      return next(err);
    }
  }

  function requireAuth(req, _res, next) {
    if (!req.auth) {
      return next(new AppError(401, 'Authentication required', 'UNAUTHORIZED'));
    }
    return next();
  }

  function requireSessionAuth(req, _res, next) {
    if (!req.auth) {
      return next(new AppError(401, 'Authentication required', 'UNAUTHORIZED'));
    }
    if (req.auth.authMethod !== 'session') {
      return next(
        new AppError(403, 'Session authentication is required for this action', 'SESSION_REQUIRED')
      );
    }
    return next();
  }

  return {
    attachAuth,
    requireAuth,
    requireSessionAuth,
  };
}
