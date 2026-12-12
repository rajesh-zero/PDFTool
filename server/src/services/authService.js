import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { AppError } from '../utils/errors.js';

const BCRYPT_ROUNDS = 10;
const ALLOWED_PRESETS = new Set(['compact_500kb', 'under_1mb', 'high_quality', 'original']);
const ALLOWED_PAGE_SIZES = new Set(['fit', 'a4', 'letter']);
const ALLOWED_FILTERS = new Set(['photo', 'colorpaper', 'blackwhite']);
const ALLOWED_THEMES = new Set(['system', 'light', 'dark']);

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    email: row.email,
    name: row.name,
    defaultPreset: row.default_preset || 'under_1mb',
    defaultPageSize: row.default_page_size || 'fit',
    defaultFilter: row.default_filter || 'photo',
    themePreference: row.theme_preference || 'system',
    createdAt: row.created_at,
  };
}

export function hashApiToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function createAuthService({ env, userRepository, apiTokenRepository }) {
  function signSessionToken(userId) {
    return jwt.sign({ sub: String(userId) }, env.jwtSecret, { expiresIn: '7d' });
  }

  function verifySessionToken(token) {
    const payload = jwt.verify(token, env.jwtSecret);
    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new AppError(401, 'Invalid session token', 'INVALID_TOKEN');
    }
    return userId;
  }

  return {
    signSessionToken,
    verifySessionToken,

    async register({ email, name, password }) {
      if (!env.allowRegistration) {
        throw new AppError(403, 'Registration is currently disabled', 'REGISTRATION_DISABLED');
      }

      const normalizedEmail = String(email || '').trim().toLowerCase();
      const normalizedName = String(name || '').trim();
      const rawPassword = String(password || '');

      if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        throw new AppError(400, 'Please provide a valid email address', 'INVALID_EMAIL');
      }
      if (!normalizedName || normalizedName.length > 120) {
        throw new AppError(400, 'Please provide a display name (1-120 characters)', 'INVALID_NAME');
      }
      if (rawPassword.length < 8) {
        throw new AppError(400, 'Password must be at least 8 characters', 'WEAK_PASSWORD');
      }

      const existing = await userRepository.findByEmail(normalizedEmail);
      if (existing) {
        throw new AppError(409, 'An account with this email already exists', 'EMAIL_EXISTS');
      }

      const passwordHash = await bcrypt.hash(rawPassword, BCRYPT_ROUNDS);
      const created = await userRepository.createUser({
        email: normalizedEmail,
        name: normalizedName,
        passwordHash,
      });

      return {
        user: sanitizeUser(created),
        token: signSessionToken(created.id),
      };
    },

    async login({ email, password }) {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      const rawPassword = String(password || '');

      if (!normalizedEmail || !rawPassword) {
        throw new AppError(400, 'Email and password are required', 'MISSING_CREDENTIALS');
      }

      const userRow = await userRepository.findByEmail(normalizedEmail);
      if (!userRow) {
        throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
      }

      const valid = await bcrypt.compare(rawPassword, userRow.password_hash);
      if (!valid) {
        throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
      }

      return {
        user: sanitizeUser(userRow),
        token: signSessionToken(userRow.id),
      };
    },

    async getCurrentUser(userId) {
      const userRow = await userRepository.findById(userId);
      if (!userRow) {
        throw new AppError(404, 'Account not found', 'USER_NOT_FOUND');
      }
      return sanitizeUser(userRow);
    },

    async updatePreferences(
      userId,
      { defaultPreset, defaultPageSize, defaultFilter, themePreference }
    ) {
      const current = await userRepository.findById(userId);
      if (!current) {
        throw new AppError(404, 'Account not found', 'USER_NOT_FOUND');
      }

      const nextPreset = defaultPreset ?? current.default_preset;
      const nextPageSize = defaultPageSize ?? current.default_page_size;
      const nextFilter = defaultFilter ?? current.default_filter ?? 'photo';
      const nextTheme = themePreference ?? current.theme_preference;

      if (!ALLOWED_PRESETS.has(nextPreset)) {
        throw new AppError(400, 'Invalid default preset', 'INVALID_PRESET');
      }
      if (!ALLOWED_PAGE_SIZES.has(nextPageSize)) {
        throw new AppError(400, 'Invalid default page size', 'INVALID_PAGE_SIZE');
      }
      if (!ALLOWED_FILTERS.has(nextFilter)) {
        throw new AppError(400, 'Invalid default filter', 'INVALID_FILTER');
      }
      if (!ALLOWED_THEMES.has(nextTheme)) {
        throw new AppError(400, 'Invalid theme preference', 'INVALID_THEME');
      }

      const updated = await userRepository.updatePreferences(userId, {
        defaultPreset: nextPreset,
        defaultPageSize: nextPageSize,
        defaultFilter: nextFilter,
        themePreference: nextTheme,
      });

      return sanitizeUser(updated);
    },

    async changePassword(userId, { currentPassword, newPassword }) {
      const userRow = await userRepository.findAuthById(userId);
      if (!userRow) {
        throw new AppError(404, 'Account not found', 'USER_NOT_FOUND');
      }

      const valid = await bcrypt.compare(String(currentPassword || ''), userRow.password_hash);
      if (!valid) {
        throw new AppError(401, 'Current password is incorrect', 'INVALID_PASSWORD');
      }

      const nextRaw = String(newPassword || '');
      if (nextRaw.length < 8) {
        throw new AppError(400, 'New password must be at least 8 characters', 'WEAK_PASSWORD');
      }

      const nextHash = await bcrypt.hash(nextRaw, BCRYPT_ROUNDS);
      await userRepository.updatePasswordAndRevokeTokens(userId, nextHash);
    },

    async authenticateApiKey(rawToken) {
      if (!rawToken || typeof rawToken !== 'string') {
        return null;
      }
      const tokenHash = hashApiToken(rawToken.trim());
      const record = await apiTokenRepository.findActiveByHash(tokenHash);
      if (!record) {
        return null;
      }
      await apiTokenRepository.touchLastUsed(record.id, record.user_id);
      return {
        userId: Number(record.user_id),
        tokenId: Number(record.id),
      };
    },
  };
}
