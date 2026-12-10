import type { SelectedImage } from '../types';

export interface LoadedImageMeta {
  width: number;
  height: number;
  previewUrl: string;
}

export async function readImageMeta(file: File): Promise<LoadedImageMeta> {
  const previewUrl = URL.createObjectURL(file);
  try {
    const img = await loadHtmlImage(previewUrl);
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      previewUrl,
    };
  } catch (err) {
    URL.revokeObjectURL(previewUrl);
    throw err;
  }
}

export function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file'));
    img.src = src;
  });
}

export interface EncodedPageImage {
  bytes: Uint8Array;
  width: number;
  height: number;
  mimeType: 'image/jpeg' | 'image/png';
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Browser failed to encode image'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

export async function encodeImageForPdf(
  item: SelectedImage,
  options: {
    scaleFactor: number;
    maxEdgePx?: number;
    quality: number;
    preferOriginalIfUnchanged?: boolean;
  }
): Promise<EncodedPageImage> {
  const { scaleFactor, maxEdgePx, quality, preferOriginalIfUnchanged } = options;

  if (
    preferOriginalIfUnchanged &&
    item.rotation === 0 &&
    scaleFactor >= 0.999 &&
    !maxEdgePx &&
    (item.file.type === 'image/jpeg' || item.file.type === 'image/png')
  ) {
    const buffer = await item.file.arrayBuffer();
    return {
      bytes: new Uint8Array(buffer),
      width: item.width,
      height: item.height,
      mimeType: item.file.type,
    };
  }

  const img = await loadHtmlImage(item.previewUrl);
  const srcWidth = img.naturalWidth || item.width;
  const srcHeight = img.naturalHeight || item.height;

  const rotated = item.rotation === 90 || item.rotation === 270;
  const orientedW = rotated ? srcHeight : srcWidth;
  const orientedH = rotated ? srcWidth : srcHeight;

  let targetW = Math.max(1, Math.round(orientedW * scaleFactor));
  let targetH = Math.max(1, Math.round(orientedH * scaleFactor));

  if (maxEdgePx && Math.max(targetW, targetH) > maxEdgePx) {
    const capRatio = maxEdgePx / Math.max(targetW, targetH);
    targetW = Math.max(1, Math.round(targetW * capRatio));
    targetH = Math.max(1, Math.round(targetH * capRatio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);

  ctx.save();
  ctx.translate(targetW / 2, targetH / 2);
  ctx.rotate((item.rotation * Math.PI) / 180);

  const drawW = rotated ? targetH : targetW;
  const drawH = rotated ? targetW : targetH;
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
  const buffer = await blob.arrayBuffer();

  return {
    bytes: new Uint8Array(buffer),
    width: targetW,
    height: targetH,
    mimeType: 'image/jpeg',
  };
}
