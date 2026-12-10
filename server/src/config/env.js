import dotenv from 'dotenv';

const DEV_JWT_FALLBACKS = new Set([
  'replace-with-a-secure-random-string-at-least-32-characters',
  'local-dev-secret-change-in-production-min-32-chars',
  'dev-secret',
  'secret',
  'changeme',
]);

export function parseBoolean(value, defaultValue = false) {
  if (value === undefined || value === null || value === '') {
    return defaultValue;
  }
  return String(value).trim().toLowerCase() === 'true';
}

export function loadEnv(source = process.env, { loadDotenv = true } = {}) {
  if (loadDotenv) {
    dotenv.config();
  }

  const nodeEnv = source.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';
  const jwtSecret = (source.JWT_SECRET || '').trim();

  if (isProduction) {
    if (!jwtSecret || jwtSecret.length < 32 || DEV_JWT_FALLBACKS.has(jwtSecret)) {
      throw new Error(
        'Invalid JWT_SECRET in production: must be set to a unique secret of at least 32 characters.'
      );
    }
  }

  return {
    nodeEnv,
    isProduction,
    port: Number(source.PORT) || 8080,
    jwtSecret: jwtSecret || 'local-dev-secret-change-in-production-min-32-chars',
    cookieSecure: parseBoolean(source.COOKIE_SECURE, isProduction),
    allowRegistration: parseBoolean(source.ALLOW_REGISTRATION, true),
    autoInitSchema: parseBoolean(source.AUTO_INIT_SCHEMA, true),
    db: {
      host: source.DB_HOST || '127.0.0.1',
      port: Number(source.DB_PORT) || 3306,
      user: source.DB_USER || 'pdflite',
      password: source.DB_PASSWORD || '',
      database: source.DB_NAME || 'pdflite',
    },
  };
}
