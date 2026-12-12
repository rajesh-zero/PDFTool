import { PDFDocument } from 'pdf-lib';
import type { PageFormat, PdfBuildOptions, PdfBuildResult, SelectedImage } from '../types';
import {
  encodeImageForPdf,
  getOrientedDimensions,
  type EncodedPageImage,
} from './imageProcessor';

const PAGE_DIMENSIONS: Record<Exclude<PageFormat, 'fit'>, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

const ONE_MB_SAFE_CEILING = 960 * 1024;
const HALF_MB_SAFE_CEILING = 480 * 1024;

async function assemblePdf(
  encodedPages: EncodedPageImage[],
  pageFormat: PageFormat
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();

  for (const pageImg of encodedPages) {
    const embedded =
      pageImg.mimeType === 'image/png'
        ? await pdfDoc.embedPng(pageImg.bytes)
        : await pdfDoc.embedJpg(pageImg.bytes);

    if (pageFormat === 'fit') {
      const maxFitPt = 842;
      const ratio = Math.min(1, maxFitPt / Math.max(pageImg.width, pageImg.height));
      const pageW = Math.max(72, Math.round(pageImg.width * ratio));
      const pageH = Math.max(72, Math.round(pageImg.height * ratio));
      const page = pdfDoc.addPage([pageW, pageH]);
      page.drawImage(embedded, {
        x: 0,
        y: 0,
        width: pageW,
        height: pageH,
      });
    } else {
      const [shortSide, longSide] = PAGE_DIMENSIONS[pageFormat];
      const isLandscape = pageImg.width > pageImg.height;
      const pageW = isLandscape ? longSide : shortSide;
      const pageH = isLandscape ? shortSide : longSide;

      const margin = 20;
      const availW = pageW - margin * 2;
      const availH = pageH - margin * 2;
      const fitScale = Math.min(availW / pageImg.width, availH / pageImg.height);
      const drawW = pageImg.width * fitScale;
      const drawH = pageImg.height * fitScale;

      const page = pdfDoc.addPage([pageW, pageH]);
      page.drawImage(embedded, {
        x: (pageW - drawW) / 2,
        y: (pageH - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
  }

  return pdfDoc.save();
}

export async function buildPdfFromImages(
  images: SelectedImage[],
  options: PdfBuildOptions
): Promise<PdfBuildResult> {
  if (images.length === 0) {
    throw new Error('Select at least one image');
  }

  const originalBytes = images.reduce((sum, img) => sum + img.file.size, 0);

  if (options.preset === 'custom') {
    const scaleFactor = Math.max(0.15, Math.min(1, options.resizePercent / 100));
    const quality = Math.max(0.2, Math.min(0.96, options.qualityPercent / 100));
    const encoded = await Promise.all(
      images.map((item) => encodeImageForPdf(item, { scaleFactor, quality, filter: options.filter }))
    );
    const pdfBytes = await assemblePdf(encoded, options.pageFormat);
    return {
      pdfBytes,
      outputBytes: pdfBytes.byteLength,
      originalBytes,
      pageCount: images.length,
      effectiveScale: Math.round(scaleFactor * 100),
      effectiveQuality: Math.round(quality * 100),
      usedFallbackCompression: false,
    };
  }

  if (options.preset === 'original') {
    const encoded = await Promise.all(
      images.map((item) =>
        encodeImageForPdf(item, {
          scaleFactor: 1,
          quality: 0.94,
          filter: options.filter,
          preferOriginalIfUnchanged: true,
        })
      )
    );
    const pdfBytes = await assemblePdf(encoded, options.pageFormat);
    return {
      pdfBytes,
      outputBytes: pdfBytes.byteLength,
      originalBytes,
      pageCount: images.length,
      effectiveScale: 100,
      effectiveQuality: 94,
      usedFallbackCompression: false,
    };
  }

  if (options.preset === 'high_quality') {
    const encoded = await Promise.all(
      images.map((item) =>
        encodeImageForPdf(item, {
          scaleFactor: 1,
          maxEdgePx: 2400,
          quality: 0.88,
          filter: options.filter,
        })
      )
    );
    const pdfBytes = await assemblePdf(encoded, options.pageFormat);
    return {
      pdfBytes,
      outputBytes: pdfBytes.byteLength,
      originalBytes,
      pageCount: images.length,
      effectiveScale: 100,
      effectiveQuality: 88,
      usedFallbackCompression: false,
    };
  }

  const targetCeiling =
    options.preset === 'compact_500kb' ? HALF_MB_SAFE_CEILING : ONE_MB_SAFE_CEILING;

  const pageFactor = images.length > 3 ? Math.max(0.55, 1 - (images.length - 2) * 0.08) : 1;

  const attempts =
    options.preset === 'compact_500kb'
      ? [
          { maxEdgePx: Math.round(1280 * pageFactor), quality: 0.72 },
          { maxEdgePx: Math.round(1080 * pageFactor), quality: 0.58 },
          { maxEdgePx: Math.round(900 * pageFactor), quality: 0.45 },
          { maxEdgePx: Math.round(720 * pageFactor), quality: 0.35 },
        ]
      : [
          { maxEdgePx: Math.round(1680 * pageFactor), quality: 0.82 },
          { maxEdgePx: Math.round(1400 * pageFactor), quality: 0.68 },
          { maxEdgePx: Math.round(1150 * pageFactor), quality: 0.54 },
          { maxEdgePx: Math.round(900 * pageFactor), quality: 0.42 },
          { maxEdgePx: Math.round(700 * pageFactor), quality: 0.32 },
        ];

  let lastPdfBytes: Uint8Array | null = null;
  let lastAttempt = attempts[0];

  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    lastAttempt = attempt;
    const encoded = await Promise.all(
      images.map((item) =>
        encodeImageForPdf(item, {
          scaleFactor: 1,
          maxEdgePx: attempt.maxEdgePx,
          quality: attempt.quality,
          filter: options.filter,
        })
      )
    );
    const pdfBytes = await assemblePdf(encoded, options.pageFormat);
    lastPdfBytes = pdfBytes;

    if (pdfBytes.byteLength <= targetCeiling) {
      const avgOriginalEdge =
        images.reduce((sum, img) => {
          const dims = getOrientedDimensions(img.width, img.height, img.rotation, img.crop);
          return sum + Math.max(dims.width, dims.height);
        }, 0) / images.length;
      const effectiveScale = Math.min(
        100,
        Math.max(15, Math.round((attempt.maxEdgePx / Math.max(1, avgOriginalEdge)) * 100))
      );

      return {
        pdfBytes,
        outputBytes: pdfBytes.byteLength,
        originalBytes,
        pageCount: images.length,
        effectiveScale,
        effectiveQuality: Math.round(attempt.quality * 100),
        usedFallbackCompression: i > 0,
      };
    }
  }

  return {
    pdfBytes: lastPdfBytes!,
    outputBytes: lastPdfBytes!.byteLength,
    originalBytes,
    pageCount: images.length,
    effectiveScale: 50,
    effectiveQuality: Math.round(lastAttempt.quality * 100),
    usedFallbackCompression: true,
  };
}

export function triggerPdfDownload(pdfBytes: Uint8Array, filename: string): void {
  const copy = new Uint8Array(pdfBytes.byteLength);
  copy.set(pdfBytes);
  const blob = new Blob([copy], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
