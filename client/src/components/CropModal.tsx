import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import type { CropRect, SelectedImage } from '../types';
import {
  drawTransformedImage,
  getOrientedDimensions,
  isFullCrop,
  loadHtmlImage,
} from '../utils/imageProcessor';

interface CropModalProps {
  image: SelectedImage;
  onApply: (crop: CropRect | undefined) => void;
  onClose: () => void;
}

type AspectPreset = 'free' | '1:1' | '4:3' | 'a4';
type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

const FULL_CROP: CropRect = { x: 0, y: 0, width: 1, height: 1 };
const MIN_NORM = 0.08;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function getTargetPixelRatio(preset: AspectPreset, imgW: number, imgH: number): number | null {
  if (preset === 'free') return null;
  if (preset === '1:1') return 1;
  if (preset === '4:3') return imgW >= imgH ? 4 / 3 : 3 / 4;
  return imgW >= imgH ? Math.SQRT2 : 1 / Math.SQRT2;
}

function fitAspectRect(normRatio: number): CropRect {
  let width = 0.88;
  let height = width / normRatio;
  if (height > 0.88) {
    height = 0.88;
    width = height * normRatio;
  }
  return {
    x: (1 - width) / 2,
    y: (1 - height) / 2,
    width,
    height,
  };
}

export function CropModal({ image, onApply, onClose }: CropModalProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const orientedDims = getOrientedDimensions(image.width, image.height, image.rotation);
  const [crop, setCrop] = useState<CropRect>(() => image.crop || FULL_CROP);
  const [aspectPreset, setAspectPreset] = useState<AspectPreset>('free');

  const dragStateRef = useRef<{
    handle: DragHandle;
    startX: number;
    startY: number;
    startCrop: CropRect;
  } | null>(null);

  useEffect(() => {
    let active = true;
    async function renderOrientedCanvas() {
      const canvas = previewCanvasRef.current;
      if (!canvas) return;
      const img = await loadHtmlImage(image.previewUrl);
      if (!active) return;

      const maxPreviewEdge = 1200;
      const scale = Math.min(1, maxPreviewEdge / Math.max(orientedDims.width, orientedDims.height));
      const drawW = Math.max(1, Math.round(orientedDims.width * scale));
      const drawH = Math.max(1, Math.round(orientedDims.height * scale));

      canvas.width = drawW;
      canvas.height = drawH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      drawTransformedImage(ctx, img, {
        targetW: drawW,
        targetH: drawH,
        rotation: image.rotation,
      });
    }

    void renderOrientedCanvas();
    return () => {
      active = false;
    };
  }, [image.previewUrl, image.rotation, orientedDims.width, orientedDims.height]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const pixelAspect = getTargetPixelRatio(aspectPreset, orientedDims.width, orientedDims.height);
  const normAspect = pixelAspect
    ? pixelAspect * (orientedDims.height / Math.max(1, orientedDims.width))
    : null;

  const handleSelectAspect = (next: AspectPreset) => {
    setAspectPreset(next);
    const pxRatio = getTargetPixelRatio(next, orientedDims.width, orientedDims.height);
    if (!pxRatio) return;
    const nRatio = pxRatio * (orientedDims.height / Math.max(1, orientedDims.width));
    setCrop(fitAspectRect(nRatio));
  };

  const beginDrag = (handle: DragHandle) => (event: ReactPointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStateRef.current = {
      handle,
      startX: event.clientX,
      startY: event.clientY,
      startCrop: crop,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragStateRef.current;
    const stage = stageRef.current;
    if (!drag || !stage) return;

    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = (event.clientX - drag.startX) / rect.width;
    const dy = (event.clientY - drag.startY) / rect.height;
    const s = drag.startCrop;

    if (drag.handle === 'move') {
      setCrop({
        ...s,
        x: clamp(s.x + dx, 0, 1 - s.width),
        y: clamp(s.y + dy, 0, 1 - s.height),
      });
      return;
    }

    let left = s.x;
    let top = s.y;
    let right = s.x + s.width;
    let bottom = s.y + s.height;

    if (drag.handle.includes('w')) {
      left = clamp(s.x + dx, 0, right - MIN_NORM);
    }
    if (drag.handle.includes('e')) {
      right = clamp(s.x + s.width + dx, left + MIN_NORM, 1);
    }
    if (drag.handle.includes('n')) {
      top = clamp(s.y + dy, 0, bottom - MIN_NORM);
    }
    if (drag.handle.includes('s')) {
      bottom = clamp(s.y + s.height + dy, top + MIN_NORM, 1);
    }

    let nextW = right - left;
    let nextH = bottom - top;

    if (normAspect) {
      if (drag.handle === 'n' || drag.handle === 's') {
        nextW = nextH * normAspect;
        if (left + nextW > 1) {
          left = Math.max(0, 1 - nextW);
        }
        if (nextW > 1) {
          nextW = 1;
          nextH = nextW / normAspect;
          left = 0;
          if (drag.handle === 'n') top = bottom - nextH;
        }
      } else {
        nextH = nextW / normAspect;
        if (drag.handle.includes('n')) {
          top = bottom - nextH;
          if (top < 0) {
            top = 0;
            nextH = bottom;
            nextW = nextH * normAspect;
            if (drag.handle.includes('w')) left = right - nextW;
          }
        } else {
          if (top + nextH > 1) {
            nextH = 1 - top;
            nextW = nextH * normAspect;
            if (drag.handle.includes('w')) left = right - nextW;
          }
        }
      }

      if (nextW < MIN_NORM || nextH < MIN_NORM) {
        return;
      }
    }

    setCrop({
      x: clamp(left, 0, 1 - MIN_NORM),
      y: clamp(top, 0, 1 - MIN_NORM),
      width: clamp(nextW, MIN_NORM, 1 - left),
      height: clamp(nextH, MIN_NORM, 1 - top),
    });
  };

  const endDrag = () => {
    dragStateRef.current = null;
  };

  const croppedPixelW = Math.max(1, Math.round(orientedDims.width * crop.width));
  const croppedPixelH = Math.max(1, Math.round(orientedDims.height * crop.height));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Crop image"
    >
      <div className="surface-card flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl shadow-xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Crop Image</h2>
            <p className="text-[11px] tabular-nums text-[var(--text-muted)]">
              {croppedPixelW} × {croppedPixelH} px
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close crop"
            className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-hidden bg-neutral-950 p-4">
          <div
            ref={stageRef}
            className="relative max-h-[56dvh] max-w-full overflow-hidden select-none touch-none"
            style={{ aspectRatio: `${orientedDims.width} / ${orientedDims.height}` }}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <canvas
              ref={previewCanvasRef}
              className="block h-full w-full"
            />

            <div
              onPointerDown={beginDrag('move')}
              className="absolute cursor-move border border-white/95"
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.width * 100}%`,
                height: `${crop.height * 100}%`,
                boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.58)',
              }}
            >
              <div className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/30" />
              <div className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/30" />
              <div className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/30" />
              <div className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/30" />

              <span
                onPointerDown={beginDrag('nw')}
                className="absolute -left-3 -top-3 flex h-7 w-7 cursor-nwse-resize items-center justify-center"
              >
                <span className="h-3.5 w-3.5 rounded-xs border-l-2 border-t-2 border-white bg-indigo-600/80 shadow" />
              </span>
              <span
                onPointerDown={beginDrag('ne')}
                className="absolute -right-3 -top-3 flex h-7 w-7 cursor-nesw-resize items-center justify-center"
              >
                <span className="h-3.5 w-3.5 rounded-xs border-r-2 border-t-2 border-white bg-indigo-600/80 shadow" />
              </span>
              <span
                onPointerDown={beginDrag('sw')}
                className="absolute -bottom-3 -left-3 flex h-7 w-7 cursor-nesw-resize items-center justify-center"
              >
                <span className="h-3.5 w-3.5 rounded-xs border-b-2 border-l-2 border-white bg-indigo-600/80 shadow" />
              </span>
              <span
                onPointerDown={beginDrag('se')}
                className="absolute -bottom-3 -right-3 flex h-7 w-7 cursor-nwse-resize items-center justify-center"
              >
                <span className="h-3.5 w-3.5 rounded-xs border-b-2 border-r-2 border-white bg-indigo-600/80 shadow" />
              </span>

              <span
                onPointerDown={beginDrag('n')}
                className="absolute -top-2.5 left-1/2 h-5 w-10 -translate-x-1/2 cursor-ns-resize flex items-center justify-center"
              >
                <span className="h-1 w-6 rounded-full bg-white shadow" />
              </span>
              <span
                onPointerDown={beginDrag('s')}
                className="absolute -bottom-2.5 left-1/2 h-5 w-10 -translate-x-1/2 cursor-ns-resize flex items-center justify-center"
              >
                <span className="h-1 w-6 rounded-full bg-white shadow" />
              </span>
              <span
                onPointerDown={beginDrag('w')}
                className="absolute -left-2.5 top-1/2 h-10 w-5 -translate-y-1/2 cursor-ew-resize flex items-center justify-center"
              >
                <span className="h-6 w-1 rounded-full bg-white shadow" />
              </span>
              <span
                onPointerDown={beginDrag('e')}
                className="absolute -right-2.5 top-1/2 h-10 w-5 -translate-y-1/2 cursor-ew-resize flex items-center justify-center"
              >
                <span className="h-6 w-1 rounded-full bg-white shadow" />
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-4 py-3">
          <div className="flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5">
            {(
              [
                { id: 'free', label: 'Free' },
                { id: '1:1', label: '1:1' },
                { id: '4:3', label: '4:3' },
                { id: 'a4', label: 'A4' },
              ] as const
            ).map((opt) => {
              const active = aspectPreset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectAspect(opt.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setAspectPreset('free');
                setCrop(FULL_CROP);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onApply(isFullCrop(crop) ? undefined : crop);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Apply</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
