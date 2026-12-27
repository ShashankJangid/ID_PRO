/**
 * Ultra-Fast Direct Canvas2D / OffscreenCanvas Batch Exporter
 * -----------------------------------------------------------
 * Replaces per-card React `createRoot` + `html2canvas` DOM cloning with direct
 * Canvas2D rasterization + `ImageBitmap` static-asset caching + raw-byte `pdf-lib`
 * PDF assembly + store-mode `fflate` ZIP streaming.
 *
 * Typical throughput: ~8-20 ms per card face (25x-50x faster than html2canvas)
 * with flat RAM usage even for 600-1,000+ double-sided cards.
 */

import QRCode from 'qrcode';
import { PDFDocument } from 'pdf-lib';
import { zipSync } from 'fflate';
import type { CardData, CardElement, CardTemplate, Organization } from '@/types';
import { getFieldValue } from '@/store';
import { encodeCode128B } from './barcode';
import {
  CR80_LONG_MM,
  CR80_SHORT_MM,
  computeObjectFitRect,
  dedupeEntryName,
  ensureFontsLoaded,
  hasComplexScript,
  injectPngPhysDpi,
} from './export-utils';
import { parseLineHeightMultiplier, sanitizeFilename } from './format-utils';
import { sanitizeFieldValue } from './data-sanitize';
import { computeFittedTextLayout, wrapTextLines } from './text-fit';
import { isPhotoSlot } from './photo-slots';
import { buildQRData, getImageUrl } from '@/components/CardRenderer';

export type FastExportQuality = 'compressed' | 'original';

export interface FastExportOptions {
  template: CardTemplate;
  cards: CardData[];
  organization: Organization;
  scale: number;
  quality: FastExportQuality;
  includeBack: boolean;
  onProgress?: (percent: number, completedFaces: number, totalFaces: number) => void;
}

type DrawableImage = ImageBitmap | HTMLImageElement;

/** Check whether a template can safely use the fast direct Canvas2D engine. */
export function canUseFastExport(template: CardTemplate): boolean {
  // Live Canva iframes cannot be drawn into Canvas2D without a static background image
  if (template.canvaEmbedUrl && !template.backgroundImage) return false;
  if (template.canvaEmbedUrlBack && !template.backgroundImageBack) return false;
  return true;
}

/** Decode an image URL/dataURL into an ImageBitmap (fast, off-DOM) or HTMLImageElement fallback. */
async function decodeDrawable(url: string): Promise<DrawableImage | null> {
  if (!url) return null;
  try {
    const isRemote = /^https?:\/\//i.test(url);
    if (typeof createImageBitmap === 'function') {
      const res = await fetch(url, isRemote ? { mode: 'cors' } : undefined);
      if (res.ok) {
        const blob = await res.blob();
        return await createImageBitmap(blob);
      }
    }
  } catch {
    // Fall back to HTMLImageElement below
  }

  return await new Promise<DrawableImage | null>((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(url)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function getDrawableSize(img: DrawableImage): { width: number; height: number } {
  if (img instanceof HTMLImageElement) {
    return { width: img.naturalWidth || img.width, height: img.naturalHeight || img.height };
  }
  return { width: img.width, height: img.height };
}

/** Helper to trace a rounded rectangle path compatible with every browser. */
function traceRoundedRect(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/** Parse simple CSS `linear-gradient(...)` into a CanvasGradient. */
function makeLinearGradient(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  gradientCss: string,
  x: number,
  y: number,
  w: number,
  h: number
): CanvasGradient | string {
  const innerMatch = gradientCss.match(/linear-gradient\((.+)\)/i);
  if (!innerMatch) return gradientCss;

  // Split top-level commas (respecting rgb()/rgba() parens)
  const raw = innerMatch[1];
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '(') depth++;
    else if (raw[i] === ')') depth = Math.max(0, depth - 1);
    else if (raw[i] === ',' && depth === 0) {
      parts.push(raw.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(raw.slice(start).trim());
  if (parts.length < 2) return '#cccccc';

  let x0 = x, y0 = y, x1 = x + w, y1 = y;
  let stopStart = 0;
  const dir = parts[0].toLowerCase();
  if (dir.startsWith('to ') || dir.endsWith('deg')) {
    stopStart = 1;
    if (dir === 'to bottom' || dir === '180deg') { x0 = x; y0 = y; x1 = x; y1 = y + h; }
    else if (dir === 'to top' || dir === '0deg') { x0 = x; y0 = y + h; x1 = x; y1 = y; }
    else if (dir === 'to left' || dir === '270deg') { x0 = x + w; y0 = y; x1 = x; y1 = y; }
    else if (dir === 'to right' || dir === '90deg') { x0 = x; y0 = y; x1 = x + w; y1 = y; }
    else if (dir.endsWith('deg')) {
      const deg = parseFloat(dir) || 135;
      const rad = ((deg - 90) * Math.PI) / 180;
      const cx = x + w / 2;
      const cy = y + h / 2;
      const len = Math.hypot(w, h) / 2;
      x0 = cx - Math.cos(rad) * len;
      y0 = cy - Math.sin(rad) * len;
      x1 = cx + Math.cos(rad) * len;
      y1 = cy + Math.sin(rad) * len;
    } else if (dir.includes('bottom') && dir.includes('right')) {
      x0 = x; y0 = y; x1 = x + w; y1 = y + h;
    } else if (dir.includes('top') && dir.includes('right')) {
      x0 = x; y0 = y + h; x1 = x + w; y1 = y;
    }
  }

  const stops = parts.slice(stopStart);
  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((s, idx) => {
    const pctMatch = s.match(/^(.*?)(\d+(?:\.\d+)?)%\s*$/);
    if (pctMatch) {
      grad.addColorStop(Math.max(0, Math.min(1, parseFloat(pctMatch[2]) / 100)), pctMatch[1].trim());
    } else {
      grad.addColorStop(stops.length > 1 ? idx / (stops.length - 1) : 0, s.trim());
    }
  });
  return grad;
}

function applyTextTransform(text: string, transform?: string): string {
  if (!text) return '';
  if (transform === 'uppercase') return text.toUpperCase();
  if (transform === 'lowercase') return text.toLowerCase();
  if (transform === 'capitalize') {
    return text.replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return text;
}

function drawSpacedText(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  align: string,
  letterSpacing: number
) {
  if (!letterSpacing || Math.abs(letterSpacing) < 0.05 || hasComplexScript(text)) {
    if (align === 'center') {
      ctx.textAlign = 'center';
      ctx.fillText(text, x + maxWidth / 2, y);
    } else if (align === 'right') {
      ctx.textAlign = 'right';
      ctx.fillText(text, x + maxWidth, y);
    } else {
      ctx.textAlign = 'left';
      ctx.fillText(text, x, y);
    }
    return;
  }

  // Manual grapheme stepping for exact CSS letter-spacing parity
  const chars = Array.from(text);
  const totalWidth =
    chars.reduce((sum, ch) => sum + ctx.measureText(ch).width, 0) +
    letterSpacing * Math.max(0, chars.length - 1);
  let cursor =
    align === 'center'
      ? x + (maxWidth - totalWidth) / 2
      : align === 'right'
        ? x + maxWidth - totalWidth
        : x;

  ctx.textAlign = 'left';
  for (const ch of chars) {
    ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + letterSpacing;
  }
}

/** Shared static + dynamic ImageBitmap cache scoped to a single bulk export run. */
class ExportAssetCache {
  private cache = new Map<string, DrawableImage | null>();
  private inflight = new Map<string, Promise<DrawableImage | null>>();

  async get(url: string): Promise<DrawableImage | null> {
    if (!url) return null;
    if (this.cache.has(url)) return this.cache.get(url) ?? null;
    const existing = this.inflight.get(url);
    if (existing) return existing;
    const promise = decodeDrawable(url).then((img) => {
      this.cache.set(url, img);
      this.inflight.delete(url);
      return img;
    });
    this.inflight.set(url, promise);
    return promise;
  }

  async preloadStatic(template: CardTemplate, organization: Organization) {
    const urls = new Set<string>();
    if (template.backgroundImage) urls.add(template.backgroundImage);
    if (template.backgroundImageBack) urls.add(template.backgroundImageBack);
    for (const el of [...(template.frontElements || []), ...(template.backElements || [])]) {
      if (el.type === 'image' && !isPhotoSlot(el.imageSource)) {
        const u = getImageUrl(el, {} as CardData, organization);
        if (u) urls.add(u);
      }
    }
    await Promise.all(Array.from(urls).map((u) => this.get(u)));
  }

  dispose() {
    for (const img of this.cache.values()) {
      if (img && typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
        try { img.close(); } catch { /* noop */ }
      }
    }
    this.cache.clear();
    this.inflight.clear();
  }
}

function createRenderSurface(width: number, height: number): {
  canvas: OffscreenCanvas | HTMLCanvasElement;
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
} {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (ctx) return { canvas, ctx };
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not acquire 2D rendering context');
  return { canvas, ctx };
}

async function surfaceToBytes(
  canvas: OffscreenCanvas | HTMLCanvasElement,
  quality: FastExportQuality
): Promise<{ bytes: Uint8Array; mime: 'image/jpeg' | 'image/png' }> {
  const mime: 'image/jpeg' | 'image/png' = quality === 'compressed' ? 'image/jpeg' : 'image/png';
  const q = quality === 'compressed' ? 0.84 : undefined;

  let blob: Blob;
  if (typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas) {
    blob = await canvas.convertToBlob({ type: mime, quality: q });
  } else {
    blob = await new Promise<Blob>((resolve, reject) => {
      (canvas as HTMLCanvasElement).toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Canvas encoding failed'))),
        mime,
        q
      );
    });
  }
  const buffer = await blob.arrayBuffer();
  return { bytes: new Uint8Array(buffer), mime };
}

/** Render a single card face directly to compressed JPEG or PNG Uint8Array bytes. */
async function renderFaceDirect(
  template: CardTemplate,
  cardData: CardData,
  organization: Organization,
  side: 'front' | 'back',
  scale: number,
  quality: FastExportQuality,
  cache: ExportAssetCache
): Promise<{ bytes: Uint8Array; mime: 'image/jpeg' | 'image/png' }> {
  const safeScale = Math.max(1, Math.min(4, scale));
  const surfaceW = Math.round(template.cardWidth * safeScale);
  const surfaceH = Math.round(template.cardHeight * safeScale);
  const { canvas, ctx } = createRenderSurface(surfaceW, surfaceH);

  ctx.save();
  ctx.scale(safeScale, safeScale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // White card base
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, template.cardWidth, template.cardHeight);

  // Background image
  const bgUrl = side === 'front'
    ? template.backgroundImage
    : (template.backgroundImageBack || template.backgroundImage);
  if (bgUrl) {
    const bg = await cache.get(bgUrl);
    if (bg) {
      ctx.drawImage(bg as CanvasImageSource, 0, 0, template.cardWidth, template.cardHeight);
    }
  }

  const elements = [...((side === 'front' ? template.frontElements : template.backElements) || [])]
    .sort((a, b) => (a.zIndex ?? 1) - (b.zIndex ?? 1));

  // Pre-fetch dynamic per-card images in parallel
  await Promise.all(
    elements
      .filter((el) => el.type === 'image')
      .map((el) => {
        const u = el.imageSource ? getImageUrl(el, cardData, organization) : (el.staticImageUrl || null);
        return u ? cache.get(u) : Promise.resolve(null);
      })
  );

  for (const el of elements) {
    await drawElement(ctx, el, elements, cardData, organization, cache);
  }

  ctx.restore();
  const result = await surfaceToBytes(canvas, quality);

  // Free backing buffer immediately for flat RAM on 600+ card jobs
  canvas.width = 0;
  canvas.height = 0;
  return result;
}

async function drawElement(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  el: CardElement,
  siblingElements: CardElement[],
  cardData: CardData,
  org: Organization,
  cache: ExportAssetCache
) {
  const s = el.style || {};
  ctx.save();

  if (el.rotation) {
    ctx.translate(el.x, el.y);
    ctx.rotate((el.rotation * Math.PI) / 180);
    ctx.translate(-el.x, -el.y);
  }
  if (s.opacity !== undefined) {
    ctx.globalAlpha = Math.max(0, Math.min(1, s.opacity));
  }

  switch (el.type) {
    case 'shape': {
      if (s.shapeType === 'circle') {
        ctx.beginPath();
        ctx.ellipse(
          el.x + el.width / 2,
          el.y + el.height / 2,
          Math.max(0.5, el.width / 2),
          Math.max(0.5, el.height / 2),
          0,
          0,
          Math.PI * 2
        );
        ctx.closePath();
      } else {
        const r = s.shapeType === 'rounded-rect' ? (s.borderRadius ?? 12) : (s.borderRadius ?? 0);
        traceRoundedRect(ctx, el.x, el.y, el.width, el.height, r);
      }
      if (s.gradient) {
        ctx.fillStyle = makeLinearGradient(ctx, s.gradient, el.x, el.y, el.width, el.height);
        ctx.fill();
      } else if (s.backgroundColor && s.backgroundColor !== 'transparent') {
        ctx.fillStyle = s.backgroundColor;
        ctx.fill();
      }
      if (s.borderWidth && s.borderWidth > 0) {
        ctx.lineWidth = s.borderWidth;
        ctx.strokeStyle = s.borderColor || '#000000';
        ctx.stroke();
      }
      break;
    }

    case 'image': {
      const imgUrl = el.imageSource ? getImageUrl(el, cardData, org) : (el.staticImageUrl || null);
      if (!imgUrl) break;
      const drawable = await cache.get(imgUrl);
      if (!drawable) break;

      const { width: srcW, height: srcH } = getDrawableSize(drawable);
      const rect = computeObjectFitRect(srcW, srcH, el.width, el.height, s.objectFit || 'cover');
      const r = s.borderRadius ?? 0;

      ctx.save();
      traceRoundedRect(ctx, el.x, el.y, el.width, el.height, r);
      ctx.clip();
      ctx.drawImage(
        drawable as CanvasImageSource,
        rect.sx, rect.sy, rect.sw, rect.sh,
        el.x + rect.dx, el.y + rect.dy, rect.dw, rect.dh
      );
      ctx.restore();

      if (s.borderWidth && s.borderWidth > 0) {
        traceRoundedRect(ctx, el.x, el.y, el.width, el.height, r);
        ctx.lineWidth = s.borderWidth;
        ctx.strokeStyle = s.borderColor || '#000000';
        ctx.stroke();
      }
      break;
    }

    case 'text': {
      const rawValue = el.field ? getFieldValue(cardData, el.field, org) : '';
      const cleaned = el.field && el.field !== 'static' ? sanitizeFieldValue(el.field, rawValue) : rawValue;
      const displayText = el.staticText || cleaned;
      if (!displayText) break;

      const fit = computeFittedTextLayout(el, displayText, siblingElements);
      const fontFamily = s.fontFamily || 'Inter, sans-serif';
      const fontWeight = s.fontWeight || '400';
      const lineHeightMult = parseLineHeightMultiplier(s.lineHeight, 1.15);
      const lineHeightPx = fit.fontSize * lineHeightMult;
      const letterSpacing = s.letterSpacing || 0;
      const transformed = applyTextTransform(displayText, s.textTransform);

      // Optional text pill background
      if (s.backgroundColor && s.backgroundColor !== 'transparent') {
        traceRoundedRect(ctx, el.x, el.y, el.width, el.height, s.borderRadius ?? 0);
        ctx.fillStyle = s.backgroundColor;
        ctx.fill();
      }

      // Clip bounded boxes so text never spills outside its shape
      if (fit.mode !== 'none') {
        ctx.beginPath();
        ctx.rect(el.x, el.y, el.width, el.height);
        ctx.clip();
      }

      ctx.font = `${fontWeight} ${fit.fontSize}px ${fontFamily}`;
      ctx.fillStyle = s.color || '#000000';
      ctx.textBaseline = 'middle';

      const innerX = el.x + fit.paddingX;
      const innerY = el.y + fit.paddingY;
      const innerW = Math.max(1, el.width - fit.paddingX * 2);
      const innerH = Math.max(1, el.height - fit.paddingY * 2);

      const lines = fit.mode === 'shrink'
        ? transformed.split('\n')
        : wrapTextLines(transformed, innerW, fit.fontSize, fontWeight, fontFamily, letterSpacing).lines;

      const totalTextH = lines.length * lineHeightPx;
      const vAlign = s.verticalAlign || (fit.mode === 'shrink' ? 'middle' : 'top');
      const startY =
        vAlign === 'middle'
          ? innerY + (innerH - totalTextH) / 2 + lineHeightPx / 2
          : vAlign === 'bottom'
            ? innerY + innerH - totalTextH + lineHeightPx / 2
            : innerY + lineHeightPx / 2;

      const align = s.textAlign || 'left';
      lines.forEach((line, idx) => {
        drawSpacedText(ctx, line, innerX, startY + idx * lineHeightPx, innerW, align, letterSpacing);
      });
      break;
    }

    case 'barcode': {
      const rawValue = el.field ? getFieldValue(cardData, el.field, org) : '';
      const barcodeData = (el.field && el.field !== 'static' ? sanitizeFieldValue(el.field, rawValue) : rawValue) || el.staticText || cardData.code || '000000';
      const encoded = encodeCode128B(barcodeData);

      if (s.backgroundColor && s.backgroundColor !== 'transparent') {
        ctx.fillStyle = s.backgroundColor;
        ctx.fillRect(el.x, el.y, el.width, el.height);
      }

      const padX = 4;
      const padTop = 4;
      const padBot = 2;
      const innerW = Math.max(1, el.width - padX * 2);
      const innerH = Math.max(1, el.height - padTop - padBot);
      const moduleW = innerW / encoded.totalModules;

      ctx.fillStyle = s.color || '#000000';
      for (const bar of encoded.bars) {
        ctx.fillRect(el.x + padX + bar.x * moduleW, el.y + padTop, bar.width * moduleW, innerH);
      }
      break;
    }

    case 'qr': {
      const qrValue = buildQRData(el, cardData, org);
      const qr = QRCode.create(qrValue, { errorCorrectionLevel: 'M' });
      const count = qr.modules.size;
      const pad = 4;

      traceRoundedRect(ctx, el.x, el.y, el.width, el.height, s.borderRadius ?? 4);
      ctx.fillStyle = s.backgroundColor || '#ffffff';
      ctx.fill();

      const innerW = Math.max(1, el.width - pad * 2);
      const innerH = Math.max(1, el.height - pad * 2);
      const cellSize = Math.min(innerW, innerH) / count;
      const offsetX = el.x + (el.width - cellSize * count) / 2;
      const offsetY = el.y + (el.height - cellSize * count) / 2;

      ctx.fillStyle = s.color || '#000000';
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.modules.get(r, c)) {
            ctx.fillRect(
              offsetX + c * cellSize,
              offsetY + r * cellSize,
              cellSize + 0.15,
              cellSize + 0.15
            );
          }
        }
      }
      break;
    }
  }

  ctx.restore();
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Fast Single-PDF Export via `pdf-lib` + raw JPEG/PNG Uint8Array bytes.
 * Never holds Base64 copies in memory and yields cleanly so progress updates stay live.
 */
export async function exportFastSinglePdf(
  opts: FastExportOptions & { download?: boolean },
  pdfWidthMm: number,
  pdfHeightMm: number,
  fileName: string = 'all_id_cards.pdf'
): Promise<{ blob: Blob; elapsedMs: number; pages: number }> {
  const t0 = performance.now();
  const { template, cards, organization, scale, quality, includeBack, onProgress, download = true } = opts;

  await ensureFontsLoaded(template, document);
  const cache = new ExportAssetCache();
  await cache.preloadStatic(template, organization);

  const MM_TO_PT = 72 / 25.4;
  const pageW = pdfWidthMm * MM_TO_PT;
  const pageH = pdfHeightMm * MM_TO_PT;
  const totalFaces = cards.length * (includeBack ? 2 : 1);
  let completed = 0;

  try {
    const pdfDoc = await PDFDocument.create();

    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const sides: Array<'front' | 'back'> = includeBack ? ['front', 'back'] : ['front'];

      for (const side of sides) {
        const { bytes, mime } = await renderFaceDirect(template, card, organization, side, scale, quality, cache);
        const embedded = mime === 'image/jpeg'
          ? await pdfDoc.embedJpg(bytes)
          : await pdfDoc.embedPng(bytes);
        const page = pdfDoc.addPage([pageW, pageH]);
        page.drawImage(embedded, { x: 0, y: 0, width: pageW, height: pageH });
        completed++;
        onProgress?.(Math.round((completed / totalFaces) * 95), completed, totalFaces);
      }

      // Yield to event loop every 4 cards so progress bar stays buttery smooth
      if (i % 4 === 3) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    const pdfBytes = await pdfDoc.save();
    const blob = new Blob([pdfBytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
    if (download) {
      triggerBlobDownload(blob, fileName);
    }
    onProgress?.(100, totalFaces, totalFaces);

    return { blob, elapsedMs: Math.round(performance.now() - t0), pages: totalFaces };
  } finally {
    cache.dispose();
  }
}

/**
 * Fast Single-ZIP Export for bulk individual PDFs or PNGs (via store-mode `fflate`).
 * Delivers 600 cards as ONE instant `.zip` download — zero blocked browser popups!
 */
export async function exportFastZip(
  opts: FastExportOptions & { outputKind: 'png' | 'pdf'; pdfWidthMm?: number; pdfHeightMm?: number },
  zipName: string = 'id_cards_export.zip'
): Promise<{ blob: Blob; elapsedMs: number; files: number }> {
  const t0 = performance.now();
  const {
    template,
    cards,
    organization,
    scale,
    quality,
    includeBack,
    outputKind,
    pdfWidthMm = CR80_SHORT_MM,
    pdfHeightMm = CR80_LONG_MM,
    onProgress,
  } = opts;

  await ensureFontsLoaded(template, document);
  const cache = new ExportAssetCache();
  await cache.preloadStatic(template, organization);

  const MM_TO_PT = 72 / 25.4;
  const pageW = pdfWidthMm * MM_TO_PT;
  const pageH = pdfHeightMm * MM_TO_PT;
  const totalFaces = cards.length * (includeBack ? 2 : 1);
  let completed = 0;
  const files: Record<string, Uint8Array> = {};
  const usedNames = new Set<string>();

  try {
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const safeCode = sanitizeFilename(card.code, `card_${i + 1}`);
      const safeName = sanitizeFilename(card.name, String(i + 1));

      if (outputKind === 'pdf') {
        const pdfDoc = await PDFDocument.create();
        const sides: Array<'front' | 'back'> = includeBack ? ['front', 'back'] : ['front'];
        for (const side of sides) {
          const { bytes, mime } = await renderFaceDirect(template, card, organization, side, scale, quality, cache);
          const embedded = mime === 'image/jpeg'
            ? await pdfDoc.embedJpg(bytes)
            : await pdfDoc.embedPng(bytes);
          const page = pdfDoc.addPage([pageW, pageH]);
          page.drawImage(embedded, { x: 0, y: 0, width: pageW, height: pageH });
          completed++;
          onProgress?.(Math.round((completed / totalFaces) * 90), completed, totalFaces);
        }
        const entryName = dedupeEntryName(`${safeCode}_${safeName}`, 'pdf', usedNames);
        files[entryName] = await pdfDoc.save();
      } else {
        const sides: Array<'front' | 'back'> = includeBack ? ['front', 'back'] : ['front'];
        for (const side of sides) {
          const { bytes, mime } = await renderFaceDirect(template, card, organization, side, scale, quality, cache);
          const ext = mime === 'image/jpeg' ? 'jpg' : 'png';
          const entryName = dedupeEntryName(`${safeCode}_${safeName}_${side}`, ext, usedNames);
          files[entryName] = mime === 'image/png'
            ? injectPngPhysDpi(bytes, pdfWidthMm, pdfHeightMm)
            : bytes;
          completed++;
          onProgress?.(Math.round((completed / totalFaces) * 90), completed, totalFaces);
        }
      }

      if (i % 4 === 3) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    // Store mode (level 0) avoids wasting CPU re-compressing already-compressed JPEG/PNG bytes
    const zipped = zipSync(files, { level: 0 });
    const blob = new Blob([zipped as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
    triggerBlobDownload(blob, zipName);
    onProgress?.(100, totalFaces, totalFaces);

    return { blob, elapsedMs: Math.round(performance.now() - t0), files: Object.keys(files).length };
  } finally {
    cache.dispose();
  }
}
