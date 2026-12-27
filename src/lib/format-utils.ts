/**
 * Shared formatting, validation, ID generation, and color helpers.
 */

let _fallbackCounter = 0;

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `${prefix}_${Date.now()}_${++_fallbackCounter}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Remove path separators and invalid filesystem characters from download filenames.
 */
export function sanitizeFilename(raw: string | undefined, fallback = 'card'): string {
  const cleaned = String(raw || '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.\s]+|[_.\s]+$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}

/**
 * Normalize a 3-digit or 6-digit hex color string into a valid #rrggbb string for <input type="color">.
 */
export function normalizeHexColor(value: string | undefined, fallback = '#000000'): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    return (
      '#' +
      trimmed[1] + trimmed[1] +
      trimmed[2] + trimmed[2] +
      trimmed[3] + trimmed[3]
    ).toLowerCase();
  }
  return fallback;
}

/**
 * Convert a hex color to HSL components, safely handling 3-digit and invalid hex values.
 */
export function hexToHSL(rawHex: string): { h: number; s: number; l: number } {
  const hex = normalizeHexColor(rawHex, '#4165b4').slice(1);
  const r = parseInt(hex.substring(0, 2), 16) / 255;
  const g = parseInt(hex.substring(2, 4), 16) / 255;
  const b = parseInt(hex.substring(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

/**
 * Parse a CSS lineHeight value (number or string like '1.4', '140%', '24px', 'normal') into a unitless multiplier.
 */
export function parseLineHeightMultiplier(lineHeight: number | string | undefined, fallback = 1.15): number {
  if (lineHeight === undefined || lineHeight === null || lineHeight === '') return fallback;
  if (typeof lineHeight === 'number') {
    return Number.isFinite(lineHeight) && lineHeight > 0 ? lineHeight : fallback;
  }
  const str = String(lineHeight).trim().toLowerCase();
  if (str === 'normal') return fallback;
  const val = parseFloat(str);
  if (!Number.isFinite(val) || val <= 0) return fallback;
  if (str.endsWith('%')) return val / 100;
  return val;
}

/**
 * Parse Excel serial dates, ISO UTC strings, DD-MM-YYYY, and DD/MM/YYYY safely.
 * Handles pre-1982 DOBs, avoids DST shifts via UTC math, and respects local timezone for ISO timestamps.
 */
export function parseSpreadsheetDate(rawVal: string | number | undefined | null): string {
  if (rawVal === undefined || rawVal === null) return '';
  const val = String(rawVal).trim();
  if (!val) return '';

  // Strict numeric check for Excel serial dates (1900-01-01 to ~2100-01-01)
  if (/^\d{1,5}(\.\d+)?$/.test(val)) {
    const num = parseFloat(val);
    if (num >= 1 && num <= 73050) {
      const utcEpochMs = Date.UTC(1899, 11, 30);
      const d = new Date(utcEpochMs + Math.round(num * 86400000));
      if (!isNaN(d.getTime())) {
        return `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}`;
      }
    }
  }

  // ISO timestamp (convert using browser's local timezone rather than hardcoding IST)
  if (/^\d{4}-\d{2}-\d{2}T/.test(val)) {
    const date = new Date(val);
    if (!isNaN(date.getTime())) {
      return `${String(date.getDate()).padStart(2, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${date.getFullYear()}`;
    }
  }

  // YYYY-MM-DD
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(val)) {
    const [y, m, d] = val.split('-');
    return `${d.padStart(2, '0')}-${m.padStart(2, '0')}-${y}`;
  }

  // DD-MM-YYYY
  if (/^\d{1,2}-\d{1,2}-\d{4}$/.test(val)) {
    const [d, m, y] = val.split('-');
    return `${d.padStart(2, '0')}-${m.padStart(2, '0')}-${y}`;
  }

  // DD/MM/YYYY
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(val)) {
    const [d, m, y] = val.split('/');
    return `${d.padStart(2, '0')}-${m.padStart(2, '0')}-${y}`;
  }

  return val;
}

/**
 * Clamp a card width/height value to a safe finite integer pixel range before
 * interpolating into HTML/CSS strings or storing imported templates.
 */
export function clampCardDimension(value: unknown, fallback = 638, min = 100, max = 4000): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

/**
 * Validate that a Canva embed URL uses HTTPS and points strictly to canva.com or a subdomain.
 */
export function isSafeCanvaEmbedUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'canva.com' || host.endsWith('.canva.com');
  } catch {
    return false;
  }
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively clone plain objects/arrays while stripping prototype-pollution keys.
 */
export function sanitizeJsonObject<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeJsonObject(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(key)) continue;
      out[key] = sanitizeJsonObject((value as Record<string, unknown>)[key]);
    }
    return out as T;
  }
  return value;
}
