import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ImagePlus,
  RotateCw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { PageFormat, PdfBuildResult, QualityPreset, SelectedImage } from '../types';
import { deriveDefaultFilename, formatBytes, sanitizePdfFilename } from '../utils/format';
import { readImageMeta } from '../utils/imageProcessor';
import { buildPdfFromImages, triggerPdfDownload } from '../utils/pdfBuilder';
import { CameraModal } from './CameraModal';

function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return true;
  }
  return navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua);
}

const PRESETS: Array<{
  id: Exclude<QualityPreset, 'custom'>;
  label: string;
  hint: string;
  defaultScale: number;
  defaultQuality: number;
}> = [
  {
    id: 'under_1mb',
    label: 'Under 1 MB',
    hint: 'Default',
    defaultScale: 75,
    defaultQuality: 80,
  },
  {
    id: 'compact_500kb',
    label: 'Compact',
    hint: '< 500 KB',
    defaultScale: 60,
    defaultQuality: 70,
  },
  {
    id: 'high_quality',
    label: 'High',
    hint: 'Crisp',
    defaultScale: 100,
    defaultQuality: 88,
  },
  {
    id: 'original',
    label: 'Original',
    hint: 'Full size',
    defaultScale: 100,
    defaultQuality: 94,
  },
];

const PAGE_FORMATS: Array<{ id: PageFormat; label: string }> = [
  { id: 'fit', label: 'Fit Image' },
  { id: 'a4', label: 'A4' },
  { id: 'letter', label: 'Letter' },
];

const ONE_MB = 1024 * 1024;

export function ConverterWorkspace() {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const imagesRef = useRef<SelectedImage[]>([]);

  const [images, setImages] = useState<SelectedImage[]>([]);
  const [preset, setPreset] = useState<QualityPreset>(user?.defaultPreset || 'under_1mb');
  const [pageFormat, setPageFormat] = useState<PageFormat>(user?.defaultPageSize || 'fit');
  const [resizePercent, setResizePercent] = useState<number>(75);
  const [qualityPercent, setQualityPercent] = useState<number>(80);
  const [filename, setFilename] = useState<string>('document');
  const [showResizePanel, setShowResizePanel] = useState<boolean>(false);
  const [showCameraModal, setShowCameraModal] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [building, setBuilding] = useState<boolean>(false);
  const [downloaded, setDownloaded] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<PdfBuildResult | null>(null);

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(() => {
    return () => {
      for (const item of imagesRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  useEffect(() => {
    if (user && images.length === 0) {
      setPreset(user.defaultPreset);
      setPageFormat(user.defaultPageSize);
    }
  }, [user, images.length]);

  const addFiles = useCallback(async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).filter((file) => file.type.startsWith('image/'));
    if (incoming.length === 0) {
      setErrorMsg('Please select an image file (JPG, PNG, WebP, or HEIC/photo).');
      return;
    }

    setErrorMsg(null);
    const loaded: SelectedImage[] = [];

    for (const file of incoming) {
      try {
        const meta = await readImageMeta(file);
        loaded.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          previewUrl: meta.previewUrl,
          width: meta.width,
          height: meta.height,
          rotation: 0,
        });
      } catch {
        setErrorMsg(`Could not open "${file.name}". Try JPG or PNG format.`);
      }
    }

    if (loaded.length > 0) {
      setImages((prev) => {
        const next = [...prev, ...loaded];
        if (prev.length === 0) {
          setFilename(deriveDefaultFilename(loaded[0].file.name, next.length));
        }
        return next;
      });
    }
  }, []);

  useEffect(() => {
    if (images.length === 0) {
      setResult(null);
      setBuilding(false);
      return;
    }

    let cancelled = false;
    setBuilding(true);
    setErrorMsg(null);

    const timer = window.setTimeout(async () => {
      try {
        const built = await buildPdfFromImages(images, {
          preset,
          pageFormat,
          resizePercent,
          qualityPercent,
        });
        if (!cancelled) {
          setResult(built);
          if (preset !== 'custom') {
            setResizePercent(built.effectiveScale);
            setQualityPercent(built.effectiveQuality);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to generate PDF');
        }
      } finally {
        if (!cancelled) {
          setBuilding(false);
        }
      }
    }, 100);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [images, preset, pageFormat, resizePercent, qualityPercent]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      void addFiles(event.target.files);
    }
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      void addFiles(event.dataTransfer.files);
    }
  };

  const handleSelectPreset = (nextPreset: Exclude<QualityPreset, 'custom'>) => {
    const cfg = PRESETS.find((p) => p.id === nextPreset);
    setPreset(nextPreset);
    if (cfg) {
      setResizePercent(cfg.defaultScale);
      setQualityPercent(cfg.defaultQuality);
    }
  };

  const rotateImage = (id: string) => {
    setImages((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, rotation: ((item.rotation + 90) % 360) as 0 | 90 | 180 | 270 }
          : item
      )
    );
  };

  const moveImage = (index: number, direction: -1 | 1) => {
    setImages((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const target = prev.find((img) => img.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((img) => img.id !== id);
    });
  };

  const clearAll = () => {
    for (const item of images) {
      URL.revokeObjectURL(item.previewUrl);
    }
    setImages([]);
    setResult(null);
    setErrorMsg(null);
    setFilename('document');
  };

  const openCamera = () => {
    if (isMobileBrowser()) {
      cameraInputRef.current?.click();
      return;
    }
    setShowCameraModal(true);
  };

  const handleDownload = async () => {
    if (!result) return;
    const outputFilename = sanitizePdfFilename(filename);
    triggerPdfDownload(result.pdfBytes, outputFilename);
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 2000);

    if (user) {
      try {
        await api.logConversion({
          filename: outputFilename,
          pageCount: result.pageCount,
          originalBytes: result.originalBytes,
          outputBytes: result.outputBytes,
          pageFormat,
          qualityPreset: preset,
          tags: [pageFormat, preset],
        });
      } catch {
        // Non-blocking metadata sync
      }
    }
  };

  const totalOriginalBytes = images.reduce((sum, img) => sum + img.file.size, 0);
  const savingsPct =
    result && totalOriginalBytes > 0
      ? Math.round(((totalOriginalBytes - result.outputBytes) / totalOriginalBytes) * 100)
      : 0;
  const isUnderOneMb = result ? result.outputBytes < ONE_MB : true;

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 sm:py-10">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleFileChange}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileChange}
      />

      {images.length === 0 ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`surface-card rounded-2xl p-6 text-center shadow-xs transition-colors sm:p-10 ${
            isDragging
              ? 'border-indigo-500 bg-indigo-500/5'
              : 'border-dashed border-[var(--border-subtle)]'
          }`}
        >
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
            <ImagePlus className="h-6 w-6" />
          </div>

          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            Image to PDF
          </h1>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--text-secondary)]">
            Select an image or take a photo. Resizes locally in your browser with a default PDF
            target under 1 MB.
          </p>

          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 active:scale-[0.99] sm:w-auto"
            >
              <ImagePlus className="h-4 w-4" />
              <span>Select Image</span>
            </button>

            <button
              type="button"
              onClick={openCamera}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] active:scale-[0.99] sm:w-auto"
            >
              <Camera className="h-4 w-4" />
              <span>Take Photo</span>
            </button>
          </div>

          <p className="mt-6 inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Processed locally on your device — no file uploads</span>
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="surface-card rounded-2xl p-4 shadow-xs sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-medium text-[var(--text-primary)]">
                {images.length} {images.length === 1 ? 'image' : 'images'} selected
                <span className="ml-2 text-xs font-normal text-[var(--text-muted)]">
                  ({formatBytes(totalOriginalBytes)} original)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
                <button
                  type="button"
                  onClick={openCamera}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Camera</span>
                </button>
                <button
                  type="button"
                  onClick={clearAll}
                  title="Clear all images"
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-rose-600 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div
              className={`grid gap-3 ${
                images.length === 1 ? 'grid-cols-1' : 'grid-cols-2 sm:grid-cols-3'
              }`}
            >
              {images.map((item, idx) => (
                <div
                  key={item.id}
                  className="group relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]"
                >
                  <div
                    className={`flex items-center justify-center overflow-hidden p-2 ${
                      images.length === 1 ? 'h-56 sm:h-64' : 'h-36'
                    }`}
                  >
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      style={{ transform: `rotate(${item.rotation}deg)` }}
                      className="max-h-full max-w-full rounded object-contain transition-transform"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-1 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs">
                    <span className="truncate text-[var(--text-secondary)]">
                      {images.length > 1 ? `${idx + 1}. ` : ''}
                      {item.width}×{item.height}
                    </span>

                    <div className="flex shrink-0 items-center gap-0.5">
                      {images.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={() => moveImage(idx, -1)}
                            disabled={idx === 0}
                            aria-label="Move earlier"
                            className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveImage(idx, 1)}
                            disabled={idx === images.length - 1}
                            aria-label="Move later"
                            className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => rotateImage(item.id)}
                        aria-label="Rotate 90 degrees"
                        className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeImage(item.id)}
                        aria-label="Remove image"
                        className="rounded p-1 text-[var(--text-muted)] hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="surface-card rounded-2xl p-4 shadow-xs sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Size & Resize
              </span>
              <button
                type="button"
                onClick={() => setShowResizePanel((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>{showResizePanel ? 'Hide sliders' : 'Fine-tune'}</span>
              </button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PRESETS.map((opt) => {
                const active = preset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectPreset(opt.id)}
                    className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                      active
                        ? 'border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <div className="text-[11px] opacity-75">{opt.hint}</div>
                  </button>
                );
              })}
            </div>

            {showResizePanel && (
              <div className="mt-4 grid gap-4 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label htmlFor="resize-range" className="font-medium text-[var(--text-secondary)]">
                      Resize dimensions
                    </label>
                    <span className="tabular-nums text-[var(--text-primary)]">{resizePercent}%</span>
                  </div>
                  <input
                    id="resize-range"
                    type="range"
                    min={20}
                    max={100}
                    step={5}
                    value={resizePercent}
                    onChange={(e) => {
                      setPreset('custom');
                      setResizePercent(Number(e.target.value));
                    }}
                    className="w-full accent-indigo-600"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label htmlFor="quality-range" className="font-medium text-[var(--text-secondary)]">
                      Image quality
                    </label>
                    <span className="tabular-nums text-[var(--text-primary)]">{qualityPercent}%</span>
                  </div>
                  <input
                    id="quality-range"
                    type="range"
                    min={30}
                    max={95}
                    step={5}
                    value={qualityPercent}
                    onChange={(e) => {
                      setPreset('custom');
                      setQualityPercent(Number(e.target.value));
                    }}
                    className="w-full accent-indigo-600"
                  />
                </div>
              </div>
            )}

            <div className="mt-4 grid gap-3 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-2">
              <div>
                <span className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  Page size
                </span>
                <div className="flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5">
                  {PAGE_FORMATS.map((fmt) => {
                    const active = pageFormat === fmt.id;
                    return (
                      <button
                        key={fmt.id}
                        type="button"
                        onClick={() => setPageFormat(fmt.id)}
                        className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {fmt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="pdf-filename"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  File name
                </label>
                <div className="flex items-center">
                  <input
                    id="pdf-filename"
                    type="text"
                    value={filename}
                    onChange={(e) => setFilename(e.target.value)}
                    placeholder="document"
                    className="input-field w-full rounded-l-xl px-3 py-1.5 text-sm"
                  />
                  <span className="rounded-r-xl border border-l-0 border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)]">
                    .pdf
                  </span>
                </div>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="surface-card flex flex-col justify-between gap-4 rounded-2xl p-4 shadow-xs sm:flex-row sm:items-center sm:p-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-[var(--text-muted)]">
                  Estimated PDF size:
                </span>
                <span className="text-base font-semibold tabular-nums text-[var(--text-primary)]">
                  {building && !result ? 'Calculating...' : result ? formatBytes(result.outputBytes) : '—'}
                </span>
                {result && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      isUnderOneMb
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {isUnderOneMb ? '< 1 MB' : '> 1 MB'}
                  </span>
                )}
              </div>
              {result && (
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {result.pageCount} {result.pageCount === 1 ? 'page' : 'pages'}
                  {savingsPct > 0 ? ` · ${savingsPct}% smaller` : ''}
                  {building ? ' · Updating…' : ''}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={!result || building}
              onClick={() => void handleDownload()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {downloaded ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Downloaded</span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  <span>Download PDF</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {showCameraModal && (
        <CameraModal
          onCapture={(file) => void addFiles([file])}
          onClose={() => setShowCameraModal(false)}
        />
      )}
    </div>
  );
}
