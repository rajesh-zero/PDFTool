import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Crop,
  Download,
  GripVertical,
  ImagePlus,
  RotateCw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type {
  CropRect,
  ImageFilter,
  PageFormat,
  PdfBuildResult,
  QualityPreset,
  SelectedImage,
} from '../types';
import { deriveDefaultFilename, formatBytes, sanitizePdfFilename } from '../utils/format';
import {
  drawTransformedImage,
  getOrientedDimensions,
  isFullCrop,
  loadHtmlImage,
  readImageMeta,
  rotateCropClockwise,
} from '../utils/imageProcessor';
import { buildPdfFromImages, triggerPdfDownload } from '../utils/pdfBuilder';
import { loadLocalPreferences } from '../utils/preferences';
import { CameraModal } from './CameraModal';
import { CropModal } from './CropModal';

function ImageThumbnail({ item, filter }: { item: SelectedImage; filter: ImageFilter }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const needsCanvas = item.rotation !== 0 || !isFullCrop(item.crop) || filter !== 'photo';

  useEffect(() => {
    if (!needsCanvas) return;
    let active = true;

    async function renderThumb() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const img = await loadHtmlImage(item.previewUrl);
      if (!active) return;

      const dims = getOrientedDimensions(item.width, item.height, item.rotation, item.crop);
      const scale = Math.min(1, 640 / Math.max(dims.width, dims.height));
      const drawW = Math.max(1, Math.round(dims.width * scale));
      const drawH = Math.max(1, Math.round(dims.height * scale));

      canvas.width = drawW;
      canvas.height = drawH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      drawTransformedImage(ctx, img, {
        targetW: drawW,
        targetH: drawH,
        rotation: item.rotation,
        crop: item.crop,
        filter,
      });
    }

    void renderThumb();
    return () => {
      active = false;
    };
  }, [needsCanvas, item.previewUrl, item.width, item.height, item.rotation, item.crop, filter]);

  if (!needsCanvas) {
    return (
      <img
        src={item.previewUrl}
        alt={item.file.name}
        className="max-h-full max-w-full rounded object-contain"
      />
    );
  }

  return <canvas ref={canvasRef} className="max-h-full max-w-full rounded object-contain" />;
}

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

const IMAGE_FILTERS: Array<{ id: ImageFilter; label: string }> = [
  { id: 'photo', label: 'Photo' },
  { id: 'colorpaper', label: 'Color Paper' },
  { id: 'blackwhite', label: 'B&W' },
];

const ONE_MB = 1024 * 1024;

export function ConverterWorkspace() {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const imagesRef = useRef<SelectedImage[]>([]);

  const localPrefs = loadLocalPreferences();
  const [images, setImages] = useState<SelectedImage[]>([]);
  const [preset, setPreset] = useState<QualityPreset>(
    user?.defaultPreset || localPrefs.defaultPreset
  );
  const [pageFormat, setPageFormat] = useState<PageFormat>(
    user?.defaultPageSize || localPrefs.defaultPageSize
  );
  const [filter, setFilter] = useState<ImageFilter>(
    user?.defaultFilter || localPrefs.defaultFilter
  );
  const [resizePercent, setResizePercent] = useState<number>(75);
  const [qualityPercent, setQualityPercent] = useState<number>(80);
  const [filename, setFilename] = useState<string>('document');
  const [showResizePanel, setShowResizePanel] = useState<boolean>(false);
  const [showCameraModal, setShowCameraModal] = useState<boolean>(false);
  const [croppingImageId, setCroppingImageId] = useState<string | null>(null);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const dragSessionRef = useRef<{
    index: number;
    startX: number;
    startY: number;
    activated: boolean;
  } | null>(null);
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
      setFilter(user.defaultFilter || 'photo');
    }
  }, [user, images.length]);

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session) return;

      if (!session.activated) {
        const dist = Math.hypot(event.clientX - session.startX, event.clientY - session.startY);
        if (dist < 6) return;
        session.activated = true;
        setDraggingIndex(session.index);
      }

      const targetEl = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest('[data-image-index]');
      if (!targetEl) return;

      const nextIndex = Number(targetEl.getAttribute('data-image-index'));
      if (!Number.isInteger(nextIndex) || nextIndex === session.index) return;

      const fromIndex = session.index;
      session.index = nextIndex;
      setDraggingIndex(nextIndex);

      setImages((prev) => {
        if (
          fromIndex < 0 ||
          fromIndex >= prev.length ||
          nextIndex < 0 ||
          nextIndex >= prev.length
        ) {
          return prev;
        }
        const copy = [...prev];
        const [moved] = copy.splice(fromIndex, 1);
        copy.splice(nextIndex, 0, moved);
        return copy;
      });
    };

    const endReorder = () => {
      if (!dragSessionRef.current) return;
      dragSessionRef.current = null;
      setDraggingIndex(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', endReorder);
    window.addEventListener('pointercancel', endReorder);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', endReorder);
      window.removeEventListener('pointercancel', endReorder);
    };
  }, []);

  const startCardReorder = (index: number) => (event: ReactPointerEvent<HTMLElement>) => {
    if (images.length < 2) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.preventDefault();
    dragSessionRef.current = {
      index,
      startX: event.clientX,
      startY: event.clientY,
      activated: false,
    };
  };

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
          filter,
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
  }, [images, preset, pageFormat, filter, resizePercent, qualityPercent]);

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
          ? {
              ...item,
              rotation: ((item.rotation + 90) % 360) as 0 | 90 | 180 | 270,
              crop: item.crop ? rotateCropClockwise(item.crop) : undefined,
            }
          : item
      )
    );
  };

  const applyCrop = (id: string, crop: CropRect | undefined) => {
    setImages((prev) =>
      prev.map((item) => (item.id === id ? { ...item, crop } : item))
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
          <div
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('Files')) {
                e.preventDefault();
                setIsDragging(true);
              }
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`surface-card rounded-2xl p-4 shadow-xs transition-colors sm:p-5 ${
              isDragging ? 'border-indigo-500 bg-indigo-500/5' : ''
            }`}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-medium text-[var(--text-primary)]">
                {images.length} {images.length === 1 ? 'image' : 'images'} selected
                <span className="ml-2 text-xs font-normal text-[var(--text-muted)]">
                  ({formatBytes(totalOriginalBytes)} original)
                </span>
                {images.length > 1 && (
                  <span className="ml-2 hidden text-xs font-normal text-[var(--text-muted)] sm:inline">
                    · Drag to reorder
                  </span>
                )}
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
              {images.map((item, idx) => {
                const dims = getOrientedDimensions(
                  item.width,
                  item.height,
                  item.rotation,
                  item.crop
                );
                const isCropped = !isFullCrop(item.crop);
                const isBeingDragged = draggingIndex === idx;
                return (
                  <div
                    key={item.id}
                    data-image-index={idx}
                    className={`group relative overflow-hidden rounded-xl border bg-[var(--bg-subtle)] transition-all ${
                      isBeingDragged
                        ? 'scale-[0.97] border-indigo-500 opacity-85 ring-2 ring-indigo-500/40'
                        : 'border-[var(--border-subtle)]'
                    }`}
                  >
                    {images.length > 1 && (
                      <div
                        onPointerDown={startCardReorder(idx)}
                        title="Drag to reorder"
                        className="absolute left-2 top-2 z-10 inline-flex cursor-grab items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] shadow-xs backdrop-blur-xs select-none touch-none active:cursor-grabbing"
                      >
                        <GripVertical className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                        <span>{idx + 1}</span>
                      </div>
                    )}

                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => removeImage(item.id)}
                      aria-label="Remove image"
                      title="Remove"
                      className={`absolute right-2 top-2 z-10 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 text-[var(--text-secondary)] shadow-xs backdrop-blur-xs transition-colors hover:text-rose-600 dark:hover:text-rose-400 ${
                        images.length === 1 ? 'p-2' : 'p-1.5'
                      }`}
                    >
                      <X className={images.length === 1 ? 'h-5 w-5' : 'h-4 w-4'} />
                    </button>

                    <div
                      onPointerDown={(e) => {
                        if (e.pointerType === 'mouse' && images.length > 1) {
                          startCardReorder(idx)(e);
                        }
                      }}
                      className={`flex items-center justify-center overflow-hidden p-2 select-none ${
                        images.length === 1
                          ? 'h-56 sm:h-64'
                          : 'h-36 cursor-grab active:cursor-grabbing'
                      }`}
                    >
                      <ImageThumbnail item={item} filter={filter} />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs">
                      <span className="truncate text-[var(--text-secondary)]">
                        {images.length > 1 ? `${idx + 1}. ` : ''}
                        {dims.width}×{dims.height}
                      </span>

                      <div className="flex shrink-0 items-center gap-1">
                        {images.length > 1 && (
                          <>
                            <button
                              type="button"
                              onClick={() => moveImage(idx, -1)}
                              disabled={idx === 0}
                              aria-label="Move earlier"
                              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-30"
                            >
                              <ChevronLeft className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveImage(idx, 1)}
                              disabled={idx === images.length - 1}
                              aria-label="Move later"
                              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-30"
                            >
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setCroppingImageId(item.id)}
                          aria-label="Crop image"
                          title="Crop image"
                          className={`rounded-lg transition-colors hover:bg-[var(--bg-subtle)] ${
                            images.length === 1 ? 'p-2' : 'p-1.5'
                          } ${
                            isCropped
                              ? 'text-indigo-600 dark:text-indigo-400'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <Crop className={images.length === 1 ? 'h-5 w-5' : 'h-4 w-4'} />
                        </button>
                        <button
                          type="button"
                          onClick={() => rotateImage(item.id)}
                          aria-label="Rotate 90 degrees"
                          title="Rotate 90°"
                          className={`rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ${
                            images.length === 1 ? 'p-2' : 'p-1.5'
                          }`}
                        >
                          <RotateCw className={images.length === 1 ? 'h-5 w-5' : 'h-4 w-4'} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="surface-card rounded-2xl p-4 shadow-xs sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Options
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

            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="size-preset"
                  className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Size & Resize
                </label>
                <select
                  id="size-preset"
                  value={preset}
                  onChange={(e) => {
                    const val = e.target.value as QualityPreset;
                    if (val === 'custom') {
                      setPreset('custom');
                      setShowResizePanel(true);
                    } else {
                      handleSelectPreset(val);
                      setShowResizePanel(false);
                    }
                  }}
                  className="input-field w-full rounded-xl px-2.5 py-2 text-sm"
                >
                  {PRESETS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label} ({opt.hint})
                    </option>
                  ))}
                  <option value="custom">
                    Custom ({resizePercent}% / {qualityPercent}%)
                  </option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="image-filter"
                  className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Filter
                </label>
                <select
                  id="image-filter"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value as ImageFilter)}
                  className="input-field w-full rounded-xl px-2.5 py-2 text-sm"
                >
                  {IMAGE_FILTERS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="page-size"
                  className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Page size
                </label>
                <select
                  id="page-size"
                  value={pageFormat}
                  onChange={(e) => setPageFormat(e.target.value as PageFormat)}
                  className="input-field w-full rounded-xl px-2.5 py-2 text-sm"
                >
                  {PAGE_FORMATS.map((fmt) => (
                    <option key={fmt.id} value={fmt.id}>
                      {fmt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pdf-filename"
                  className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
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
                    className="input-field w-full rounded-l-xl px-3 py-2 text-sm"
                  />
                  <span className="rounded-r-xl border border-l-0 border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-2 text-xs font-medium text-[var(--text-muted)]">
                    .pdf
                  </span>
                </div>
              </div>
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

      {croppingImageId &&
        (() => {
          const targetImage = images.find((img) => img.id === croppingImageId);
          if (!targetImage) return null;
          return (
            <CropModal
              image={targetImage}
              onApply={(nextCrop) => applyCrop(targetImage.id, nextCrop)}
              onClose={() => setCroppingImageId(null)}
            />
          );
        })()}
    </div>
  );
}
