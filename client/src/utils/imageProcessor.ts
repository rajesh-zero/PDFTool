import type { CropRect, ImageFilter, SelectedImage } from '../types';

function clampByte(val: number): number {
  return val < 0 ? 0 : val > 255 ? 255 : val;
}

function smoothGrid(grid: Float32Array, size: number): Float32Array {
  const out = new Float32Array(grid.length);
  for (let gy = 0; gy < size; gy++) {
    for (let gx = 0; gx < size; gx++) {
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = gy + dy;
        if (ny < 0 || ny >= size) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = gx + dx;
          if (nx < 0 || nx >= size) continue;
          const idx = (ny * size + nx) * 3;
          sumR += grid[idx];
          sumG += grid[idx + 1];
          sumB += grid[idx + 2];
          count++;
        }
      }
      const dst = (gy * size + gx) * 3;
      out[dst] = sumR / count;
      out[dst + 1] = sumG / count;
      out[dst + 2] = sumB / count;
    }
  }
  return out;
}

function estimateLocalPaperGrid(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  gridSize: number
): Float32Array {
  const grid = new Float32Array(gridSize * gridSize * 3);
  const samples: Array<{ luma: number; r: number; g: number; b: number }> = [];

  for (let gy = 0; gy < gridSize; gy++) {
    const y0 = Math.floor((gy * height) / gridSize);
    const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * height) / gridSize));
    const stepY = Math.max(1, Math.floor((y1 - y0) / 7));

    for (let gx = 0; gx < gridSize; gx++) {
      const x0 = Math.floor((gx * width) / gridSize);
      const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * width) / gridSize));
      const stepX = Math.max(1, Math.floor((x1 - x0) / 7));

      samples.length = 0;
      for (let y = y0; y < y1; y += stepY) {
        for (let x = x0; x < x1; x += stepX) {
          const p = (y * width + x) * 4;
          const r = data[p];
          const g = data[p + 1];
          const b = data[p + 2];
          samples.push({ luma: 0.299 * r + 0.587 * g + 0.114 * b, r, g, b });
        }
      }

      samples.sort((a, b) => a.luma - b.luma);
      const pickIdx = Math.min(samples.length - 1, Math.floor(samples.length * 0.85));
      const picked = samples[pickIdx] || { luma: 255, r: 255, g: 255, b: 255 };

      const dst = (gy * gridSize + gx) * 3;
      grid[dst] = Math.max(115, picked.r);
      grid[dst + 1] = Math.max(115, picked.g);
      grid[dst + 2] = Math.max(115, picked.b);
    }
  }

  return smoothGrid(smoothGrid(grid, gridSize), gridSize);
}

export function applyPaperFilter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  filter: ImageFilter
): void {
  if (filter === 'photo' || width < 4 || height < 4) {
    return;
  }

  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const gridSize = 20;
  const grid = estimateLocalPaperGrid(data, width, height, gridSize);

  const maxGain = filter === 'blackwhite' ? 1.24 : 1.42;
  const targetWhite = filter === 'blackwhite' ? 246 : 244;

  for (let y = 0; y < height; y++) {
    const fy = ((y + 0.5) / height) * gridSize - 0.5;
    const gy0 = Math.max(0, Math.min(gridSize - 1, Math.floor(fy)));
    const gy1 = Math.max(0, Math.min(gridSize - 1, gy0 + 1));
    const ty = Math.max(0, Math.min(1, fy - gy0));

    for (let x = 0; x < width; x++) {
      const fx = ((x + 0.5) / width) * gridSize - 0.5;
      const gx0 = Math.max(0, Math.min(gridSize - 1, Math.floor(fx)));
      const gx1 = Math.max(0, Math.min(gridSize - 1, gx0 + 1));
      const tx = Math.max(0, Math.min(1, fx - gx0));

      const i00 = (gy0 * gridSize + gx0) * 3;
      const i10 = (gy0 * gridSize + gx1) * 3;
      const i01 = (gy1 * gridSize + gx0) * 3;
      const i11 = (gy1 * gridSize + gx1) * 3;

      const bgR =
        (grid[i00] * (1 - tx) + grid[i10] * tx) * (1 - ty) +
        (grid[i01] * (1 - tx) + grid[i11] * tx) * ty;
      const bgG =
        (grid[i00 + 1] * (1 - tx) + grid[i10 + 1] * tx) * (1 - ty) +
        (grid[i01 + 1] * (1 - tx) + grid[i11 + 1] * tx) * ty;
      const bgB =
        (grid[i00 + 2] * (1 - tx) + grid[i10 + 2] * tx) * (1 - ty) +
        (grid[i01 + 2] * (1 - tx) + grid[i11 + 2] * tx) * ty;

      const p = (y * width + x) * 4;
      const r0 = data[p];
      const g0 = data[p + 1];
      const b0 = data[p + 2];

      const nr = Math.min(252, r0 * Math.min(maxGain, targetWhite / Math.max(bgR, 100)));
      const ng = Math.min(252, g0 * Math.min(maxGain, targetWhite / Math.max(bgG, 100)));
      const nb = Math.min(252, b0 * Math.min(maxGain, targetWhite / Math.max(bgB, 100)));

      if (filter === 'blackwhite') {
        const origGray = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
        const normGray = 0.299 * nr + 0.587 * ng + 0.114 * nb;
        const mixed = normGray * 0.4 + origGray * 0.6;
        const toned = 140 + (mixed - 140) * 1.12;
        const byte = clampByte(toned);
        data[p] = byte;
        data[p + 1] = byte;
        data[p + 2] = byte;
        continue;
      }

      // Color Paper: gentle paper-like balance without harsh white blowout
      const mr = nr * 0.68 + r0 * 0.32;
      const mg = ng * 0.68 + g0 * 0.32;
      const mb = nb * 0.68 + b0 * 0.32;

      const cr = 128 + (mr - 128) * 1.1;
      const cg = 128 + (mg - 128) * 1.1;
      const cb = 128 + (mb - 128) * 1.1;

      const cLuma = 0.299 * cr + 0.587 * cg + 0.114 * cb;
      const satBoost = 1.06;

      data[p] = clampByte(cLuma + (cr - cLuma) * satBoost);
      data[p + 1] = clampByte(cLuma + (cg - cLuma) * satBoost);
      data[p + 2] = clampByte(cLuma + (cb - cLuma) * satBoost);
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

export function isFullCrop(crop?: CropRect): boolean {
  if (!crop) return true;
  return (
    crop.x <= 0.001 &&
    crop.y <= 0.001 &&
    crop.width >= 0.999 &&
    crop.height >= 0.999
  );
}

export function getOrientedDimensions(
  width: number,
  height: number,
  rotation: 0 | 90 | 180 | 270,
  crop?: CropRect
): { width: number; height: number } {
  const rotated = rotation === 90 || rotation === 270;
  const orientedW = rotated ? height : width;
  const orientedH = rotated ? width : height;
  if (!crop || isFullCrop(crop)) {
    return { width: orientedW, height: orientedH };
  }
  return {
    width: Math.max(1, Math.round(orientedW * crop.width)),
    height: Math.max(1, Math.round(orientedH * crop.height)),
  };
}

export function rotateCropClockwise(crop: CropRect): CropRect {
  return {
    x: Math.max(0, Math.min(1, 1 - crop.y - crop.height)),
    y: Math.max(0, Math.min(1, crop.x)),
    width: crop.height,
    height: crop.width,
  };
}

export function drawTransformedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  options: {
    targetW: number;
    targetH: number;
    rotation: 0 | 90 | 180 | 270;
    crop?: CropRect;
    filter?: ImageFilter;
  }
): void {
  const { targetW, targetH, rotation, crop, filter = 'photo' } = options;
  const activeCrop = crop && !isFullCrop(crop) ? crop : { x: 0, y: 0, width: 1, height: 1 };
  const rotated = rotation === 90 || rotation === 270;

  const fullW = targetW / activeCrop.width;
  const fullH = targetH / activeCrop.height;
  const drawW = rotated ? fullH : fullW;
  const drawH = rotated ? fullW : fullH;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);

  ctx.save();
  ctx.translate(-activeCrop.x * fullW, -activeCrop.y * fullH);
  ctx.translate(fullW / 2, fullH / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  applyPaperFilter(ctx, targetW, targetH, filter);
}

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
    filter?: ImageFilter;
    preferOriginalIfUnchanged?: boolean;
  }
): Promise<EncodedPageImage> {
  const { scaleFactor, maxEdgePx, quality, filter = 'photo', preferOriginalIfUnchanged } = options;

  if (
    preferOriginalIfUnchanged &&
    filter === 'photo' &&
    item.rotation === 0 &&
    isFullCrop(item.crop) &&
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

  const { width: croppedW, height: croppedH } = getOrientedDimensions(
    srcWidth,
    srcHeight,
    item.rotation,
    item.crop
  );

  let targetW = Math.max(1, Math.round(croppedW * scaleFactor));
  let targetH = Math.max(1, Math.round(croppedH * scaleFactor));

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

  drawTransformedImage(ctx, img, {
    targetW,
    targetH,
    rotation: item.rotation,
    crop: item.crop,
    filter,
  });

  const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
  const buffer = await blob.arrayBuffer();

  return {
    bytes: new Uint8Array(buffer),
    width: targetW,
    height: targetH,
    mimeType: 'image/jpeg',
  };
}
