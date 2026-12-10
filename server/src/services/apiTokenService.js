import crypto from 'node:crypto';
import { AppError } from '../utils/errors.js';
import { hashApiToken } from './authService.js';

function formatToken(row) {
  return {
    id: Number(row.id),
    name: row.name,
    tokenPrefix: row.token_prefix,
    lastUsedAt: row.last_used_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
  };
}

export function createApiTokenService({ apiTokenRepository }) {
  return {
    async listTokens(userId) {
      const rows = await apiTokenRepository.listByUserId(userId);
      return rows.map(formatToken);
    },

    async createToken(userId, name) {
      const cleanName = String(name || '').trim();
      if (!cleanName || cleanName.length > 120) {
        throw new AppError(400, 'Token name must be 1-120 characters', 'INVALID_TOKEN_NAME');
      }

      const secretBytes = crypto.randomBytes(24).toString('hex');
      const plaintext = `pdfl_${secretBytes}`;
      const tokenHash = hashApiToken(plaintext);
      const tokenPrefix = plaintext.slice(0, 12);

      const created = await apiTokenRepository.createToken({
        userId,
        name: cleanName,
        tokenHash,
        tokenPrefix,
      });

      return {
        token: formatToken(created),
        plaintext,
      };
    },

    async revokeToken(userId, tokenId) {
      const id = Number(tokenId);
      if (!Number.isInteger(id) || id <= 0) {
        throw new AppError(400, 'Invalid token id', 'INVALID_TOKEN_ID');
      }
      const revoked = await apiTokenRepository.revokeToken(id, userId);
      if (!revoked) {
        throw new AppError(404, 'API token not found or already revoked', 'TOKEN_NOT_FOUND');
      }
    },
  };
}
