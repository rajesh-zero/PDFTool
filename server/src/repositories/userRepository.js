export function createUserRepository(pool) {
  return {
    async findByEmail(email) {
      const [rows] = await pool.query(
        `SELECT id, email, name, password_hash, default_preset, default_page_size, default_filter, theme_preference, created_at
         FROM users
         WHERE email = ?
         LIMIT 1`,
        [email]
      );
      return rows[0] || null;
    },

    async findById(userId) {
      const [rows] = await pool.query(
        `SELECT id, email, name, default_preset, default_page_size, default_filter, theme_preference, created_at
         FROM users
         WHERE id = ?
         LIMIT 1`,
        [userId]
      );
      return rows[0] || null;
    },

    async findAuthById(userId) {
      const [rows] = await pool.query(
        `SELECT id, email, name, password_hash, default_preset, default_page_size, default_filter, theme_preference, created_at
         FROM users
         WHERE id = ?
         LIMIT 1`,
        [userId]
      );
      return rows[0] || null;
    },

    async createUser({ email, name, passwordHash }) {
      const [result] = await pool.query(
        `INSERT INTO users (email, name, password_hash)
         VALUES (?, ?, ?)`,
        [email, name, passwordHash]
      );
      return this.findById(result.insertId);
    },

    async updatePreferences(
      userId,
      { defaultPreset, defaultPageSize, defaultFilter, themePreference }
    ) {
      await pool.query(
        `UPDATE users
         SET default_preset = ?, default_page_size = ?, default_filter = ?, theme_preference = ?
         WHERE id = ?`,
        [defaultPreset, defaultPageSize, defaultFilter, themePreference, userId]
      );
      return this.findById(userId);
    },

    async updatePasswordAndRevokeTokens(userId, passwordHash) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.query(
          `UPDATE users
           SET password_hash = ?
           WHERE id = ?`,
          [passwordHash, userId]
        );
        await conn.query(
          `UPDATE api_tokens
           SET revoked_at = CURRENT_TIMESTAMP
           WHERE user_id = ? AND revoked_at IS NULL`,
          [userId]
        );
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    },
  };
}
