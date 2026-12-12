import type { ImageFilter, PageFormat, QualityPreset } from '../types';

const STORAGE_KEY = 'pdflite_preferences';

export interface ConverterPreferences {
  defaultPreset: Exclude<QualityPreset, 'custom'>;
  defaultPageSize: PageFormat;
  defaultFilter: ImageFilter;
}

const DEFAULTS: ConverterPreferences = {
  defaultPreset: 'under_1mb',
  defaultPageSize: 'fit',
  defaultFilter: 'photo',
};

const VALID_PRESETS = new Set(['under_1mb', 'compact_500kb', 'high_quality', 'original']);
const VALID_PAGE_SIZES = new Set(['fit', 'a4', 'letter']);
const VALID_FILTERS = new Set(['photo', 'colorpaper', 'blackwhite']);

export function loadLocalPreferences(): ConverterPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<ConverterPreferences>;
    return {
      defaultPreset: VALID_PRESETS.has(String(parsed.defaultPreset))
        ? (parsed.defaultPreset as ConverterPreferences['defaultPreset'])
        : DEFAULTS.defaultPreset,
      defaultPageSize: VALID_PAGE_SIZES.has(String(parsed.defaultPageSize))
        ? (parsed.defaultPageSize as PageFormat)
        : DEFAULTS.defaultPageSize,
      defaultFilter: VALID_FILTERS.has(String(parsed.defaultFilter))
        ? (parsed.defaultFilter as ImageFilter)
        : DEFAULTS.defaultFilter,
    };
  } catch {
    return DEFAULTS;
  }
}

export function saveLocalPreferences(prefs: ConverterPreferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage access errors
  }
}
