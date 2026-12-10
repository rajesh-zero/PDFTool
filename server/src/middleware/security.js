import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

export function createHelmetMiddleware(env) {
  const directives = {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'blob:', 'data:'],
    connectSrc: ["'self'", 'blob:'],
    fontSrc: ["'self'", 'data:'],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    frameAncestors: ["'self'"],
    formAction: ["'self'"],
  };

  if (!env.cookieSecure) {
    directives.upgradeInsecureRequests = null;
  }

  return helmet({
    contentSecurityPolicy: {
      directives,
    },
    hsts: env.cookieSecure ? undefined : false,
    crossOriginOpenerPolicy: env.cookieSecure ? { policy: 'same-origin' } : false,
  });
}

export function createApiRateLimiter() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later.' },
  });
}

export function createAuthRateLimiter() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please try again in 15 minutes.' },
  });
}
