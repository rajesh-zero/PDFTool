export type ThemeMode = 'system' | 'light' | 'dark';

export type QualityPreset =
  | 'under_1mb'
  | 'compact_500kb'
  | 'high_quality'
  | 'original'
  | 'custom';

export type PageFormat = 'fit' | 'a4' | 'letter';

export interface SelectedImage {
  id: string;
  file: File;
  previewUrl: string;
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
}

export interface PdfBuildOptions {
  preset: QualityPreset;
  pageFormat: PageFormat;
  resizePercent: number;
  qualityPercent: number;
}

export interface PdfBuildResult {
  pdfBytes: Uint8Array;
  outputBytes: number;
  originalBytes: number;
  pageCount: number;
  effectiveScale: number;
  effectiveQuality: number;
  usedFallbackCompression: boolean;
}

export interface User {
  id: number;
  email: string;
  name: string;
  defaultPreset: Exclude<QualityPreset, 'custom'>;
  defaultPageSize: PageFormat;
  themePreference: ThemeMode;
  createdAt: string;
}

export interface ApiToken {
  id: number;
  name: string;
  tokenPrefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface ConversionEntry {
  id: number;
  filename: string;
  pageCount: number;
  originalBytes: number;
  outputBytes: number;
  pageFormat: string;
  qualityPreset: string;
  tags: string[];
  createdAt: string;
}
