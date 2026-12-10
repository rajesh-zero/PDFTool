export function createConversionRepository(pool) {
  return {
    async listByUserId(userId, limit = 50) {
      const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
      const [rows] = await pool.query(
        `SELECT id, filename, page_count, original_bytes, output_bytes, page_format, quality_preset, tags_json, created_at
         FROM conversion_history
         WHERE user_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT ?`,
        [userId, safeLimit]
      );
      return rows;
    },

    async createEntry({
      userId,
      filename,
      pageCount,
      originalBytes,
      outputBytes,
      pageFormat,
      qualityPreset,
      tagsJson,
    }) {
      const [result] = await pool.query(
        `INSERT INTO conversion_history
         (user_id, filename, page_count, original_bytes, output_bytes, page_format, quality_preset, tags_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [userId, filename, pageCount, originalBytes, outputBytes, pageFormat, qualityPreset, tagsJson]
      );
      const [rows] = await pool.query(
        `SELECT id, filename, page_count, original_bytes, output_bytes, page_format, quality_preset, tags_json, created_at
         FROM conversion_history
         WHERE id = ? AND user_id = ?
         LIMIT 1`,
        [result.insertId, userId]
      );
      return rows[0] || null;
    },

    async deleteEntry(entryId, userId) {
      const [result] = await pool.query(
        `DELETE FROM conversion_history
         WHERE id = ? AND user_id = ?`,
        [entryId, userId]
      );
      return result.affectedRows > 0;
    },

    async clearByUserId(userId) {
      await pool.query(
        `DELETE FROM conversion_history
         WHERE user_id = ?`,
        [userId]
      );
    },
  };
}
