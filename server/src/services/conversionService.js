import { AppError } from '../utils/errors.js';
import { toCsv } from '../utils/csv.js';

function formatEntry(row) {
  let tags = [];
  if (row.tags_json) {
    try {
      const parsed = JSON.parse(row.tags_json);
      if (Array.isArray(parsed)) {
        tags = parsed;
      }
    } catch {
      tags = [];
    }
  }

  return {
    id: Number(row.id),
    filename: row.filename,
    pageCount: Number(row.page_count),
    originalBytes: Number(row.original_bytes),
    outputBytes: Number(row.output_bytes),
    pageFormat: row.page_format,
    qualityPreset: row.quality_preset,
    tags,
    createdAt: row.created_at,
  };
}

export function createConversionService({ conversionRepository }) {
  return {
    async listConversions(userId, limit = 50) {
      const rows = await conversionRepository.listByUserId(userId, limit);
      return rows.map(formatEntry);
    },

    async logConversion(userId, payload) {
      const filename = String(payload?.filename || '').trim().slice(0, 255);
      if (!filename) {
        throw new AppError(400, 'Filename is required', 'INVALID_FILENAME');
      }

      const pageCount = Math.max(1, Math.min(Number(payload?.pageCount) || 1, 500));
      const originalBytes = Math.max(0, Number(payload?.originalBytes) || 0);
      const outputBytes = Math.max(0, Number(payload?.outputBytes) || 0);
      const pageFormat = String(payload?.pageFormat || 'fit').slice(0, 32);
      const qualityPreset = String(payload?.qualityPreset || 'under_1mb').slice(0, 32);
      const tags = Array.isArray(payload?.tags)
        ? payload.tags.map((tag) => String(tag).trim().slice(0, 40)).filter(Boolean).slice(0, 10)
        : [];

      const created = await conversionRepository.createEntry({
        userId,
        filename,
        pageCount,
        originalBytes,
        outputBytes,
        pageFormat,
        qualityPreset,
        tagsJson: JSON.stringify(tags),
      });

      return formatEntry(created);
    },

    async deleteConversion(userId, entryId) {
      const id = Number(entryId);
      if (!Number.isInteger(id) || id <= 0) {
        throw new AppError(400, 'Invalid conversion id', 'INVALID_ID');
      }
      const deleted = await conversionRepository.deleteEntry(id, userId);
      if (!deleted) {
        throw new AppError(404, 'Conversion entry not found', 'NOT_FOUND');
      }
    },

    async exportCsv(userId) {
      const entries = await this.listConversions(userId, 200);
      const headers = [
        'ID',
        'Filename',
        'Pages',
        'Original Bytes',
        'Output PDF Bytes',
        'Page Format',
        'Preset',
        'Tags',
        'Created At',
      ];
      const rows = entries.map((item) => [
        item.id,
        item.filename,
        item.pageCount,
        item.originalBytes,
        item.outputBytes,
        item.pageFormat,
        item.qualityPreset,
        item.tags.join('; '),
        item.createdAt,
      ]);
      return toCsv(headers, rows);
    },
  };
}
