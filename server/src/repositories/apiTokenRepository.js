export function createApiTokenRepository(pool) {
  return {
    async listByUserId(userId) {
      const [rows] = await pool.query(
        `SELECT id, name, token_prefix, last_used_at, revoked_at, created_at
         FROM api_tokens
         WHERE user_id = ?
         ORDER BY created_at DESC, id DESC`,
        [userId]
      );
      return rows;
    },

    async createToken({ userId, name, tokenHash, tokenPrefix }) {
      const [result] = await pool.query(
        `INSERT INTO api_tokens (user_id, name, token_hash, token_prefix)
         VALUES (?, ?, ?, ?)`,
        [userId, name, tokenHash, tokenPrefix]
      );
      const [rows] = await pool.query(
        `SELECT id, name, token_prefix, last_used_at, revoked_at, created_at
         FROM api_tokens
         WHERE id = ? AND user_id = ?
         LIMIT 1`,
        [result.insertId, userId]
      );
      return rows[0] || null;
    },

    async findActiveByHash(tokenHash) {
      const [rows] = await pool.query(
        `SELECT id, user_id, name, token_prefix, revoked_at
         FROM api_tokens
         WHERE token_hash = ? AND revoked_at IS NULL
         LIMIT 1`,
        [tokenHash]
      );
      return rows[0] || null;
    },

    async touchLastUsed(tokenId, userId) {
      await pool.query(
        `UPDATE api_tokens
         SET last_used_at = CURRENT_TIMESTAMP
         WHERE id = ? AND user_id = ?`,
        [tokenId, userId]
      );
    },

    async revokeToken(tokenId, userId) {
      const [result] = await pool.query(
        `UPDATE api_tokens
         SET revoked_at = CURRENT_TIMESTAMP
         WHERE id = ? AND user_id = ? AND revoked_at IS NULL`,
        [tokenId, userId]
      );
      return result.affectedRows > 0;
    },
  };
}
