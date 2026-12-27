export type ObjectFitMode = 'fill' | 'cover' | 'contain' | 'none' | 'scale-down';

export interface ObjectFitRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

export interface TemplateFontSpec {
  family: string;
  weight: string;
}

/**
 * Single source of truth for Google Fonts used in the Card Designer,
 * Preview canvas, and PDF/PNG export iframe.
 */
export const EXPORT_GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=DM+Sans:wght@300;400;500;600;700&family=Playfair+Display:wght@400;600;700&family=Noto+Sans+Devanagari:wght@400;600;700&display=swap';

/**
 * Compute exact source/destination rectangles matching CSS `object-fit`
 * (with default `object-position: 50% 50%`) for `ctx.drawImage`.
 */
export function computeObjectFitRect(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  mode: string = 'fill'
): ObjectFitRect {
  if (
    !Number.isFinite(srcW) || !Number.isFinite(srcH) || srcW <= 0 || srcH <= 0 ||
    !Number.isFinite(dstW) || !Number.isFinite(dstH) || dstW <= 0 || dstH <= 0
  ) {
    return { sx: 0, sy: 0, sw: 0, sh: 0, dx: 0, dy: 0, dw: 0, dh: 0 };
  }

  let effectiveMode: ObjectFitMode = 'fill';
  if (mode === 'cover' || mode === 'contain' || mode === 'none' || mode === 'scale-down') {
    effectiveMode = mode;
  }

  if (effectiveMode === 'scale-down') {
    effectiveMode = srcW <= dstW && srcH <= dstH ? 'none' : 'contain';
  }

  if (effectiveMode === 'fill') {
    return { sx: 0, sy: 0, sw: srcW, sh: srcH, dx: 0, dy: 0, dw: dstW, dh: dstH };
  }

  if (effectiveMode === 'none') {
    const sw = Math.min(srcW, dstW);
    const sh = Math.min(srcH, dstH);
    const sx = (srcW - sw) / 2;
    const sy = (srcH - sh) / 2;
    const dx = (dstW - sw) / 2;
    const dy = (dstH - sh) / 2;
    return { sx, sy, sw, sh, dx, dy, dw: sw, dh: sh };
  }

  const srcRatio = srcW / srcH;
  const dstRatio = dstW / dstH;

  if (effectiveMode === 'cover') {
    if (srcRatio > dstRatio) {
      const sw = srcH * dstRatio;
      const sx = (srcW - sw) / 2;
      return { sx, sy: 0, sw, sh: srcH, dx: 0, dy: 0, dw: dstW, dh: dstH };
    }
    const sh = srcW / dstRatio;
    const sy = (srcH - sh) / 2;
    return { sx: 0, sy, sw: srcW, sh, dx: 0, dy: 0, dw: dstW, dh: dstH };
  }

  // contain
  if (srcRatio > dstRatio) {
    const dh = dstW / srcRatio;
    const dy = (dstH - dh) / 2;
    return { sx: 0, sy: 0, sw: srcW, sh: srcH, dx: 0, dy, dw: dstW, dh };
  }
  const dw = dstH * srcRatio;
  const dx = (dstW - dw) / 2;
  return { sx: 0, sy: 0, sw: srcW, sh: srcH, dx, dy: 0, dw, dh: dstH };
}

/**
 * Determine whether an image needs offscreen canvas pre-rasterization
 * because html2canvas 1.4.1 ignores CSS `object-fit`.
 */
export function shouldRasterizeObjectFit(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  mode: string = 'fill'
): boolean {
  if (
    !Number.isFinite(srcW) || !Number.isFinite(srcH) || srcW <= 0 || srcH <= 0 ||
    !Number.isFinite(dstW) || !Number.isFinite(dstH) || dstW <= 0 || dstH <= 0
  ) {
    return false;
  }
  if (mode === 'fill') return false;
  if (mode === 'none' || mode === 'scale-down') {
    return srcW !== dstW || srcH !== dstH;
  }
  if (mode !== 'cover' && mode !== 'contain') return false;
  const srcRatio = srcW / srcH;
  const dstRatio = dstW / dstH;
  return Math.abs(srcRatio - dstRatio) > 0.005;
}

/**
 * Extract the primary font family token and normalize it for `document.fonts.load`.
 */
export function normalizePrimaryFontFamily(fontFamily?: string): string {
  if (!fontFamily) return 'Inter';
  const primary = fontFamily.split(',')[0]?.trim().replace(/^['"]|['"]$/g, '') || 'Inter';
  return primary;
}

/**
 * Collect unique `{ family, weight }` font specifications used by a template.
 */
export function extractTemplateFonts(template: {
  frontElements?: Array<{ type?: string; style?: { fontFamily?: string; fontWeight?: string | number } }>;
  backElements?: Array<{ type?: string; style?: { fontFamily?: string; fontWeight?: string | number } }>;
}): TemplateFontSpec[] {
  const seen = new Set<string>();
  const specs: TemplateFontSpec[] = [];
  const genericFamilies = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui']);

  const add = (familyRaw?: string, weightRaw?: string | number) => {
    const family = normalizePrimaryFontFamily(familyRaw);
    if (!family || genericFamilies.has(family.toLowerCase())) return;
    const weight = String(weightRaw || '400').trim() || '400';
    const key = `${weight}::${family.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    specs.push({ family, weight });
  };

  const allElements = [
    ...(template.frontElements || []),
    ...(template.backElements || []),
  ];
  for (const el of allElements) {
    if (el.type === 'text') {
      add(el.style?.fontFamily || 'Inter, sans-serif', el.style?.fontWeight || '400');
    }
  }
  if (specs.length === 0) {
    add('Inter', '400');
    add('Inter', '700');
  }
  return specs;
}

/**
 * Pre-rasterize an HTMLImageElement onto an offscreen canvas with exact CSS `object-fit`
 * geometry so html2canvas draws an undistorted 1:1 bitmap.
 * Returns null if the image is not loaded or canvas export is blocked by CORS taint.
 */
export function rasterizeObjectFitImage(
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
  mode: string,
  scale: number
): string | null {
  if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;
  const safeScale = Math.max(1, Math.min(4, Number.isFinite(scale) ? scale : 2));
  const canvasW = Math.max(1, Math.round(targetW * safeScale));
  const canvasH = Math.max(1, Math.round(targetH * safeScale));

  const rect = computeObjectFitRect(img.naturalWidth, img.naturalHeight, canvasW, canvasH, mode);
  if (rect.sw <= 0 || rect.sh <= 0 || rect.dw <= 0 || rect.dh <= 0) return null;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, canvasW, canvasH);
  ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, rect.dx, rect.dy, rect.dw, rect.dh);

  try {
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

/**
 * Load all font families/weights required by the template into `targetDoc.fonts`
 * with a bounded timeout so offline environments never hang indefinitely.
 */
export async function ensureFontsLoaded(
  template: {
    frontElements?: Array<{ type?: string; style?: { fontFamily?: string; fontWeight?: string | number } }>;
    backElements?: Array<{ type?: string; style?: { fontFamily?: string; fontWeight?: string | number } }>;
  },
  targetDoc: Document,
  timeoutMs: number = 5000
): Promise<void> {
  if (!targetDoc.fonts) return;

  const specs = extractTemplateFonts(template);
  const loadTasks = Promise.allSettled([
    ...specs.map((spec) =>
      targetDoc.fonts.load(`${spec.weight} 16px "${spec.family}"`)
    ),
    targetDoc.fonts.ready,
  ]);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
  });

  try {
    await Promise.race([loadTasks, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Work around html2canvas 1.4.1's broken `renderTextWithLetterSpacing`, which drops
 * `letterSpacing` when advancing between graphemes (compressing headings/labels and
 * shifting centered text left). Converts elements with non-zero letter-spacing inside
 * the CLONED export document into per-grapheme spans with `margin-right` and
 * `letter-spacing: 0px` so html2canvas paints every glyph at its real DOM position.
 *
 * Skips complex Indic/RTL scripts so ligature shaping stays intact.
 */
export function applyLetterSpacingWorkaround(
  rootEl: HTMLElement,
  clonedDoc: Document
): void {
  const win = clonedDoc.defaultView;
  const textEls = rootEl.querySelectorAll('[data-element-type="text"]');

  textEls.forEach((node) => {
    const el = node as HTMLElement;
    const rawLs = el.style.letterSpacing || (win ? win.getComputedStyle(el).letterSpacing : '');
    const ls = parseFloat(rawLs);
    if (!Number.isFinite(ls) || Math.abs(ls) < 0.05) return;

    // Only transform plain single-text-node elements so child markup is never clobbered.
    if (el.childNodes.length !== 1 || el.childNodes[0].nodeType !== 3) return;
    const text = el.childNodes[0].textContent || '';
    if (!text || hasComplexScript(text)) return;

    // Respect CSS text-transform before splitting graphemes; skip `capitalize` so per-letter spans aren't all uppercased
    const transform = el.style.textTransform || (win ? win.getComputedStyle(el).textTransform : 'none');
    if (transform === 'capitalize') return;
    const finalText =
      transform === 'uppercase'
        ? text.toUpperCase()
        : transform === 'lowercase'
          ? text.toLowerCase()
          : text;

    type IntlSegmenterCtor = new (
      locales?: string | string[],
      options?: { granularity: 'grapheme' }
    ) => { segment: (input: string) => Iterable<{ segment: string }> };
    const SegmenterCtor =
      typeof Intl !== 'undefined'
        ? (Intl as typeof Intl & { Segmenter?: IntlSegmenterCtor }).Segmenter
        : undefined;
    const segmenter =
      typeof SegmenterCtor === 'function'
        ? new SegmenterCtor(undefined, { granularity: 'grapheme' })
        : null;

    const lines = finalText.split('\n');
    const frag = clonedDoc.createDocumentFragment();

    lines.forEach((line, lineIdx) => {
      if (lineIdx > 0) frag.appendChild(clonedDoc.createElement('br'));
      if (!line) return;

      const graphemes: string[] = segmenter
        ? Array.from(segmenter.segment(line), (s: { segment: string }) => s.segment)
        : Array.from(line);

      // Group consecutive non-whitespace graphemes into nowrap spans so word wrapping
      // matches the original element instead of breaking mid-word.
      let wordSpan: HTMLSpanElement | null = null;
      const flushWord = () => {
        if (wordSpan) {
          frag.appendChild(wordSpan);
          wordSpan = null;
        }
      };

      graphemes.forEach((ch, idx) => {
        const isSpace = /\s/.test(ch);
        const isLastOnLine = idx === graphemes.length - 1;
        const span = clonedDoc.createElement('span');
        span.textContent = ch;
        if (!isLastOnLine) {
          span.style.marginRight = `${ls}px`;
        }
        if (isSpace) {
          flushWord();
          frag.appendChild(span);
        } else {
          if (!wordSpan) {
            wordSpan = clonedDoc.createElement('span');
            wordSpan.style.whiteSpace = 'nowrap';
          }
          wordSpan.appendChild(span);
        }
      });
      flushWord();
    });

    el.textContent = '';
    el.appendChild(frag);
    el.style.letterSpacing = '0px';
    if (transform === 'uppercase' || transform === 'lowercase') {
      el.style.textTransform = 'none';
    }
  });
}

const COMPLEX_SCRIPT_TEXT_RE =
  // eslint-disable-next-line no-misleading-character-class
  /[\u0590-\u07FF\u0900-\u109F\u1780-\u18AF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** True when text contains RTL or Indic combining scripts whose ligatures must not be split. */
export function hasComplexScript(text: string): boolean {
  return Boolean(text) && COMPLEX_SCRIPT_TEXT_RE.test(text);
}

/**
 * Guarantee unique archive entry names across bulk ZIP exports.
 * Duplicate card codes/names become `base_2.ext`, `base_3.ext`, ... instead of
 * silently overwriting earlier cards.
 */
export function dedupeEntryName(
  baseName: string,
  ext: string,
  usedNames: Set<string>
): string {
  const safeExt = ext.replace(/^\.+/, '').toLowerCase() || 'bin';
  const safeBase = baseName.trim() || 'card';
  let candidate = `${safeBase}.${safeExt}`;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    candidate = `${safeBase}_${counter}.${safeExt}`;
    counter++;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Compute a safe, crisp rasterization scale for bulk exports.
 * Caps huge (200+ card) lossless PNG batches at 2x (~600 DPI CR80) to avoid browser OOM
 * while honoring the user's Standard (2x) / HD (3x) preference everywhere else.
 */
export function getBatchExportScale(
  quality: 'compressed' | 'original',
  cardCount: number,
  outputKind: 'pdf' | 'png' | 'print'
): number {
  const preferred = quality === 'compressed' ? 2 : 3;
  if (outputKind === 'png' && cardCount >= 200) {
    return 2;
  }
  if (cardCount >= 1000 && preferred > 2) {
    return 2;
  }
  return preferred;
}

/** Exact CR80 / ISO/IEC 7810 ID-1 physical card dimensions in millimetres. */
export const CR80_LONG_MM = 85.6;
export const CR80_SHORT_MM = 53.98;

/**
 * Resolve exact CR80 / ISO/IEC 7810 ID-1 PDF dimensions in mm from template orientation:
 * - Landscape (`cardWidth > cardHeight`): `85.60 × 53.98 mm`
 * - Portrait (`cardHeight >= cardWidth`): `53.98 × 85.60 mm`
 * Never falls back to 96 DPI (which inflated templates without `dpi` to 168.8 × 267.2 mm).
 */
export function getCR80PdfDimensions(
  cardWidth?: number,
  cardHeight?: number
): { cardW: number; cardH: number; orientation: 'landscape' | 'portrait' } {
  const isLandscape = Number(cardWidth) > Number(cardHeight);
  return isLandscape
    ? { cardW: CR80_LONG_MM, cardH: CR80_SHORT_MM, orientation: 'landscape' }
    : { cardW: CR80_SHORT_MM, cardH: CR80_LONG_MM, orientation: 'portrait' };
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array, start: number, length: number): number {
  let c = 0xffffffff;
  for (let i = start; i < start + length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Embed a standard PNG `pHYs` chunk so Photoshop, Word, Illustrator, and card printers
 * read the exported PNG at the exact physical CR80 size (`widthMm × heightMm`).
 * Safe no-op if bytes are not a valid PNG.
 */
export function injectPngPhysDpi(
  pngBytes: Uint8Array,
  widthMm: number,
  heightMm: number
): Uint8Array {
  if (
    pngBytes.length < 33 ||
    pngBytes[0] !== 0x89 ||
    pngBytes[1] !== 0x50 ||
    pngBytes[2] !== 0x4e ||
    pngBytes[3] !== 0x47 ||
    pngBytes[4] !== 0x0d ||
    pngBytes[5] !== 0x0a ||
    pngBytes[6] !== 0x1a ||
    pngBytes[7] !== 0x0a ||
    widthMm <= 0 ||
    heightMm <= 0
  ) {
    return pngBytes;
  }

  const view = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
  const ihdrLen = view.getUint32(8, false);
  const insertOffset = 8 + 4 + 4 + ihdrLen + 4; // right after IHDR chunk
  if (ihdrLen < 8 || insertOffset > pngBytes.length) return pngBytes;

  const widthPx = view.getUint32(16, false);
  const heightPx = view.getUint32(20, false);
  if (widthPx === 0 || heightPx === 0) return pngBytes;

  const ppmX = Math.max(1, Math.round(widthPx / (widthMm / 1000)));
  const ppmY = Math.max(1, Math.round(heightPx / (heightMm / 1000)));

  // Build 21-byte pHYs chunk: 4 len + 4 type + 9 data + 4 CRC
  const chunk = new Uint8Array(21);
  const cView = new DataView(chunk.buffer);
  cView.setUint32(0, 9, false);
  chunk[4] = 0x70; // 'p'
  chunk[5] = 0x48; // 'H'
  chunk[6] = 0x59; // 'Y'
  chunk[7] = 0x73; // 's'
  cView.setUint32(8, ppmX, false);
  cView.setUint32(12, ppmY, false);
  chunk[16] = 1; // unit specifier: meter
  cView.setUint32(17, crc32(chunk, 4, 13), false);

  // If a pHYs chunk already exists immediately before IDAT, replace it instead of duplicating
  let skipStart = -1;
  let skipEnd = -1;
  let pos = insertOffset;
  while (pos + 12 <= pngBytes.length) {
    const len = view.getUint32(pos, false);
    const t0 = pngBytes[pos + 4];
    const t1 = pngBytes[pos + 5];
    const t2 = pngBytes[pos + 6];
    const t3 = pngBytes[pos + 7];
    if (t0 === 0x49 && t1 === 0x44 && t2 === 0x41 && t3 === 0x54) break; // IDAT
    if (t0 === 0x70 && t1 === 0x48 && t2 === 0x59 && t3 === 0x73) {
      skipStart = pos;
      skipEnd = pos + 12 + len;
      break;
    }
    pos += 12 + len;
  }

  if (skipStart >= 0 && skipEnd <= pngBytes.length) {
    const out = new Uint8Array(pngBytes.length - (skipEnd - skipStart) + chunk.length);
    out.set(pngBytes.subarray(0, skipStart), 0);
    out.set(chunk, skipStart);
    out.set(pngBytes.subarray(skipEnd), skipStart + chunk.length);
    return out;
  }

  const out = new Uint8Array(pngBytes.length + chunk.length);
  out.set(pngBytes.subarray(0, insertOffset), 0);
  out.set(chunk, insertOffset);
  out.set(pngBytes.subarray(insertOffset), insertOffset + chunk.length);
  return out;
}
