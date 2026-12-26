import type { CardElement, DataField } from '../types/index.ts';
import { parseLineHeightMultiplier } from './format-utils.ts';

export type ResolvedFitMode = 'shrink' | 'shrink-wrap' | 'none';

const SINGLE_LINE_SHRINK_FIELDS = new Set<DataField>([
  'name',
  'role',
  'code',
  'contact',
  'emergency',
  'dob',
  'blood',
  'issued',
  'valid',
  'orgName',
  'orgPhone',
  'orgEmail',
  'orgWebsite',
  'orgEmergency',
]);

const MULTI_LINE_WRAP_FIELDS = new Set<DataField>([
  'address',
  'orgAddress',
  'custom1',
  'custom2',
  'custom3',
  'orgTagline',
]);

/** Resolve effective fit mode when style.autoFit is omitted or set to 'auto'. */
export function getResolvedFitMode(el: Pick<CardElement, 'field' | 'style'>): ResolvedFitMode {
  const mode = el.style?.autoFit ?? 'auto';
  if (mode === 'shrink' || mode === 'shrink-wrap' || mode === 'none') {
    return mode;
  }
  if (!el.field || el.field === 'static') {
    return 'none';
  }
  if (SINGLE_LINE_SHRINK_FIELDS.has(el.field)) return 'shrink';
  if (MULTI_LINE_WRAP_FIELDS.has(el.field)) return 'shrink-wrap';
  return 'shrink';
}

/**
 * Find the smallest background rectangle/rounded-rect shape that visually encloses `el`.
 * Works for patterns like an emergency number text placed over a pink rounded-rect box.
 */
export function findEnclosingShape(
  el: CardElement,
  siblingElements: CardElement[]
): CardElement | null {
  if (!siblingElements || siblingElements.length === 0) return null;
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const elZ = el.zIndex ?? 1;

  let best: CardElement | null = null;
  let bestArea = Infinity;

  for (const cand of siblingElements) {
    if (cand.id === el.id || cand.type !== 'shape') continue;
    const shapeType = cand.style?.shapeType;
    if (shapeType === 'line') continue;
    const candZ = cand.zIndex ?? 1;
    if (candZ > elZ) continue;
    // Ignore full-card background shapes
    if (cand.width >= 580 && cand.height >= 580) continue;

    const inside =
      cx >= cand.x &&
      cx <= cand.x + cand.width &&
      cy >= cand.y &&
      cy <= cand.y + cand.height;
    if (!inside) continue;

    // Require shape to be genuinely larger than the text element's height or width
    if (cand.width < el.width * 0.5 || cand.height < el.height * 0.7) continue;

    const area = cand.width * cand.height;
    if (area < bestArea) {
      bestArea = area;
      best = cand;
    }
  }

  return best;
}

// Lazy singleton browser canvas for accurate text measurement
let cachedCtx: CanvasRenderingContext2D | null = null;

/** Measure rendered text width using Canvas 2D in browsers, with a deterministic fallback in Node tests. */
export function measureTextWidth(
  text: string,
  fontSize: number,
  fontWeight: string = '400',
  fontFamily: string = 'Inter, sans-serif',
  letterSpacing: number = 0
): number {
  if (!text) return 0;
  const extraSpacing = letterSpacing > 0 ? letterSpacing * Math.max(0, text.length - 1) : 0;

  if (typeof document !== 'undefined') {
    if (!cachedCtx) {
      const canvas = document.createElement('canvas');
      cachedCtx = canvas.getContext('2d');
    }
    if (cachedCtx) {
      cachedCtx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
      return cachedCtx.measureText(text).width + extraSpacing;
    }
  }

  // Deterministic character-width fallback for headless Node unit tests
  const isBold = Number(fontWeight) >= 600;
  const factor = isBold ? 0.62 : 0.55;
  let width = 0;
  for (const ch of text) {
    if (ch === ' ') width += fontSize * 0.3;
    else if (/[ilI1.,:;|!']/.test(ch)) width += fontSize * 0.32;
    else if (/[mwMW@]/.test(ch)) width += fontSize * 0.88;
    else if (/[A-Z]/.test(ch)) width += fontSize * (isBold ? 0.69 : 0.63);
    else if (/[0-9]/.test(ch)) width += fontSize * (isBold ? 0.61 : 0.56);
    else width += fontSize * factor;
  }
  return width + extraSpacing;
}

/** Simulate CSS word-wrapping into lines matching `maxWidth`. */
export function wrapTextLines(
  text: string,
  maxWidth: number,
  fontSize: number,
  fontWeight: string,
  fontFamily: string,
  letterSpacing: number = 0
): { lines: string[]; widestLine: number; hadUnbreakableOverflow: boolean } {
  if (!text || maxWidth <= 0) {
    return { lines: text ? text.split('\n') : [], widestLine: 0, hadUnbreakableOverflow: false };
  }

  const lines: string[] = [];
  let widestLine = 0;
  let hadUnbreakableOverflow = false;

  for (const rawLine of text.split('\n')) {
    const words = rawLine.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }

    let current = words[0];
    let currentWidth = measureTextWidth(current, fontSize, fontWeight, fontFamily, letterSpacing);
    if (currentWidth > maxWidth) {
      hadUnbreakableOverflow = true;
    }

    for (let i = 1; i < words.length; i++) {
      const word = words[i];
      const candidate = `${current} ${word}`;
      const candWidth = measureTextWidth(candidate, fontSize, fontWeight, fontFamily, letterSpacing);
      if (candWidth <= maxWidth) {
        current = candidate;
        currentWidth = candWidth;
      } else {
        lines.push(current);
        widestLine = Math.max(widestLine, currentWidth);
        current = word;
        currentWidth = measureTextWidth(word, fontSize, fontWeight, fontFamily, letterSpacing);
        if (currentWidth > maxWidth) {
          hadUnbreakableOverflow = true;
        }
      }
    }
    lines.push(current);
    widestLine = Math.max(widestLine, currentWidth);
  }

  return { lines, widestLine, hadUnbreakableOverflow };
}

export interface FitResult {
  mode: ResolvedFitMode;
  fontSize: number;
  originalFontSize: number;
  paddingX: number;
  paddingY: number;
  innerWidth: number;
  innerHeight: number;
  lineCount: number;
  shrunk: boolean;
  overflowsWidth: boolean;
  overflowsHeight: boolean;
}

/**
 * Compute optimal font size, padding, and overflow telemetry for a text element.
 * Respects `el.style.autoFit`, `minFontSize`, `paddingX`/`paddingY`, and enclosing shape boxes.
 */
export function computeFittedTextLayout(
  el: CardElement,
  rawText: string,
  siblingElements: CardElement[] = []
): FitResult {
  const s = el.style || {};
  const mode = getResolvedFitMode(el);
  const originalFontSize = s.fontSize || 14;
  const fontFamily = s.fontFamily || 'Inter, sans-serif';
  const fontWeight = s.fontWeight || '400';
  const letterSpacing = s.letterSpacing || 0;
  const lineHeight = parseLineHeightMultiplier(s.lineHeight, 1.15);

  const measuredText =
    s.textTransform === 'uppercase'
      ? rawText.toUpperCase()
      : s.textTransform === 'lowercase'
        ? rawText.toLowerCase()
        : rawText;

  const enclosing = findEnclosingShape(el, siblingElements);
  const defaultPadX = s.backgroundColor ? 8 : enclosing ? 4 : 0;
  const defaultPadY = s.backgroundColor ? 4 : enclosing ? 2 : 0;
  const paddingX = s.paddingX !== undefined ? Math.max(0, s.paddingX) : defaultPadX;
  const paddingY = s.paddingY !== undefined ? Math.max(0, s.paddingY) : defaultPadY;

  const rawInnerW = Math.max(1, el.width - paddingX * 2);
  // If sitting inside an enclosing shape, also clamp usable width to the shape's remaining inner space
  const maxShapeW = enclosing
    ? Math.max(1, enclosing.x + enclosing.width - 6 - (el.x + paddingX))
    : rawInnerW;
  const innerWidth = enclosing ? Math.min(rawInnerW, maxShapeW) : rawInnerW;
  const innerHeight = Math.max(1, el.height - paddingY * 2);

  if (mode === 'none' || !measuredText) {
    const wrapped = wrapTextLines(measuredText, innerWidth, originalFontSize, fontWeight, fontFamily, letterSpacing);
    const totalH = wrapped.lines.length * originalFontSize * lineHeight;
    return {
      mode,
      fontSize: originalFontSize,
      originalFontSize,
      paddingX,
      paddingY,
      innerWidth,
      innerHeight,
      lineCount: wrapped.lines.length || 1,
      shrunk: false,
      overflowsWidth: wrapped.hadUnbreakableOverflow || wrapped.widestLine > innerWidth + 1,
      overflowsHeight: totalH > innerHeight + 2,
    };
  }

  const defaultMin = mode === 'shrink-wrap' ? 7 : 8;
  const minFontSize = Math.min(originalFontSize, Math.max(5, s.minFontSize ?? defaultMin));

  if (mode === 'shrink') {
    const widestInputLine = measuredText
      .split('\n')
      .reduce((max, line) => Math.max(max, line.length), 0);
    if (widestInputLine === 0) {
      return {
        mode,
        fontSize: originalFontSize,
        originalFontSize,
        paddingX,
        paddingY,
        innerWidth,
        innerHeight,
        lineCount: 1,
        shrunk: false,
        overflowsWidth: false,
        overflowsHeight: false,
      };
    }

    const lines = measuredText.split('\n');
    let size = originalFontSize;
    while (size > minFontSize) {
      const fitsWidth = lines.every(
        (line) => measureTextWidth(line, size, fontWeight, fontFamily, letterSpacing) <= innerWidth
      );
      const fitsHeight = lines.length * size * lineHeight <= Math.max(innerHeight, originalFontSize * 1.15);
      if (fitsWidth && fitsHeight) break;
      size = Math.max(minFontSize, Math.round((size - 0.5) * 10) / 10);
    }

    const overflowsWidth = lines.some(
      (line) => measureTextWidth(line, size, fontWeight, fontFamily, letterSpacing) > innerWidth + 1
    );
    const overflowsHeight = lines.length * size * lineHeight > innerHeight + 4;

    return {
      mode,
      fontSize: size,
      originalFontSize,
      paddingX,
      paddingY,
      innerWidth,
      innerHeight,
      lineCount: lines.length,
      shrunk: size < originalFontSize,
      overflowsWidth,
      overflowsHeight,
    };
  }

  // mode === 'shrink-wrap'
  let size = originalFontSize;
  let wrapped = wrapTextLines(measuredText, innerWidth, size, fontWeight, fontFamily, letterSpacing);

  while (size > minFontSize) {
    const totalH = wrapped.lines.length * size * lineHeight;
    if (!wrapped.hadUnbreakableOverflow && totalH <= innerHeight) {
      break;
    }
    size = Math.max(minFontSize, Math.round((size - 0.5) * 10) / 10);
    wrapped = wrapTextLines(measuredText, innerWidth, size, fontWeight, fontFamily, letterSpacing);
  }

  const finalH = wrapped.lines.length * size * lineHeight;
  return {
    mode,
    fontSize: size,
    originalFontSize,
    paddingX,
    paddingY,
    innerWidth,
    innerHeight,
    lineCount: wrapped.lines.length,
    shrunk: size < originalFontSize,
    overflowsWidth: wrapped.hadUnbreakableOverflow || wrapped.widestLine > innerWidth + 1,
    overflowsHeight: finalH > innerHeight + 2,
  };
}
