import type { CardData, DataField } from '../types/index.ts';
import { parseSpreadsheetDate } from './format-utils.ts';

const NULL_SENTINELS = new Set([
  '',
  'null',
  '(null)',
  'undefined',
  'nan',
  'n/a',
  'na',
  'n.a.',
  'nil',
  'none',
  'null value',
  '-',
  '--',
  '---',
  '#n/a',
  '#value!',
  '#ref!',
  '#num!',
  '#div/0!',
  '#name?',
]);

const SENTINEL_DATES = new Set([
  '00-00-0000',
  '0000-00-00',
  '00/00/0000',
  '01-01-1900',
  '1900-01-01',
  '01/01/1900',
  '1899-12-30',
  '30-12-1899',
]);

// Zero-width chars and non-printable control chars (preserving \n and \t)
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200D\uFEFF]/g;

/** Returns true if a scalar value represents empty / null / spreadsheet-error garbage. */
export function isNullLike(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'number' && !Number.isFinite(value)) return true;
  const normalized = String(value)
    .replace(CONTROL_CHARS_RE, '')
    .replace(/\u00A0/g, ' ')
    .trim()
    .toLowerCase();
  return NULL_SENTINELS.has(normalized);
}

/** Normalize whitespace and strip control chars / null sentinel strings. */
export function cleanText(value: unknown): string {
  if (value === null || value === undefined) return '';
  const cleaned = String(value)
    .replace(CONTROL_CHARS_RE, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
  if (NULL_SENTINELS.has(cleaned.toLowerCase())) return '';
  return cleaned;
}

function normalizeNumericString(raw: string): string {
  const trimmed = raw.trim();
  // Excel float suffix like "9818478560.0" or "12345.00"
  if (/^[+-]?\d+\.0+$/.test(trimmed)) {
    return trimmed.replace(/\.0+$/, '');
  }
  // Scientific notation like "9.81848E+09"
  if (/^[+-]?\d+(?:\.\d+)?[eE][+-]?\d+$/.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) {
      return num.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 0 });
    }
  }
  return trimmed;
}

/**
 * Sanitize an address scalar, array, or nested object:
 * - Drops null/undefined/"NULL"/"N/A" tokens
 * - Drops empty comma segments ("201010, , , NULL" -> "201010")
 * - Preserves intentional multi-line breaks
 */
export function sanitizeAddress(value: unknown): string {
  if (value === null || value === undefined) return '';

  if (Array.isArray(value)) {
    return value
      .map((item) => sanitizeAddress(item))
      .filter(Boolean)
      .join(', ');
  }

  if (typeof value === 'object') {
    const parts: string[] = [];
    const collect = (node: unknown) => {
      if (node === null || node === undefined) return;
      if (typeof node !== 'object') {
        const cleaned = sanitizeAddress(node);
        if (cleaned) parts.push(cleaned);
        return;
      }
      if (Array.isArray(node)) {
        node.forEach(collect);
        return;
      }
      for (const k of Object.keys(node as Record<string, unknown>)) {
        collect((node as Record<string, unknown>)[k]);
      }
    };
    collect(value);
    return parts.filter(Boolean).join(', ');
  }

  const raw = String(value)
    .replace(CONTROL_CHARS_RE, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const lines = raw
    .split('\n')
    .map((line) => {
      const tokens = line
        .split(/[,;]+/)
        .map((tok) => {
          const t = tok.replace(/[ \t]+/g, ' ').trim();
          if (!t || NULL_SENTINELS.has(t.toLowerCase())) return '';
          return t;
        })
        .filter(Boolean);
      return tokens.join(', ');
    })
    .filter(Boolean);

  return lines.join('\n').trim();
}

/**
 * Sanitize phone numbers while preserving international prefixes (+91, 00971...).
 * Removes null sentinels, trailing .0 Excel floats, scientific notation, and stray commas.
 */
export function sanitizePhone(value: unknown): string {
  const base = cleanText(value);
  if (!base) return '';

  // Remove leading/trailing commas, semicolons, quotes
  const stripped = base.replace(/^[,;'"`\s]+|[,;'"`\s]+$/g, '');
  if (!stripped || isNullLike(stripped)) return '';

  // Handle pure numeric Excel artifacts first (e.g. "9818478560.0" or "9.81848E+09")
  const numericNormalized = normalizeNumericString(stripped);
  if (numericNormalized !== stripped) {
    return numericNormalized;
  }

  // Strip stray characters other than digits, +, -, (, ), /, and spaces
  const cleaned = stripped
    .replace(/[^\d+\-()/\s]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/^[,\s/-]+|[,\s/-]+$/g, '')
    .trim();

  if (!cleaned || !/\d/.test(cleaned)) return '';
  return cleaned;
}

/** Sanitize ID/Roll/Admission code (strips trailing Excel .0 float & null sentinels). */
export function sanitizeCode(value: unknown): string {
  const base = cleanText(value);
  if (!base) return '';
  return normalizeNumericString(base);
}

/** Normalize blood group strings like "o + " -> "O+", "ab -ve" -> "AB-". */
export function sanitizeBloodGroup(value: unknown): string {
  const base = cleanText(value);
  if (!base) return '';
  const compact = base
    .toUpperCase()
    .replace(/\b(GROUP|GRP|BLOOD)\b/g, '')
    .replace(/\b(POSITIVE|POS)\b/g, '+')
    .replace(/\b(NEGATIVE|NEG)\b/g, '-')
    .replace(/\+?VE\b/g, (m) => (m.startsWith('+') ? '+' : ''))
    .replace(/\s+/g, '')
    .trim();

  const match = compact.match(/^(A|B|AB|O)([+-])?$/);
  if (match) {
    return `${match[1]}${match[2] || ''}`;
  }
  // Keep unexpected non-null blood values (e.g., "Bombay") cleanly trimmed
  return base.toUpperCase();
}

/** Parse spreadsheet dates and clear sentinel placeholders (NULL, 00-00-0000, 1900-01-01). */
export function sanitizeDate(value: unknown): string {
  if (isNullLike(value)) return '';
  const raw = cleanText(value);
  if (!raw || SENTINEL_DATES.has(raw)) return '';
  const parsed = parseSpreadsheetDate(raw);
  if (!parsed || isNullLike(parsed) || SENTINEL_DATES.has(parsed)) return '';
  return parsed;
}

/** Dispatch sanitization by ID Card Studio DataField. */
export function sanitizeFieldValue(field: DataField | undefined, value: unknown): string {
  if (value === null || value === undefined) return '';
  // Never corrupt data/image URLs
  if (field === 'photo' || field === 'fatherPhoto' || field === 'motherPhoto' || field === 'guardianPhoto') {
    return typeof value === 'string' ? value.trim() : '';
  }

  switch (field) {
    case 'address':
    case 'orgAddress':
      return sanitizeAddress(value);
    case 'contact':
    case 'emergency':
    case 'orgPhone':
    case 'orgEmergency':
      return sanitizePhone(value);
    case 'code':
      return sanitizeCode(value);
    case 'blood':
      return sanitizeBloodGroup(value);
    case 'dob':
    case 'issued':
    case 'valid':
      return sanitizeDate(value);
    case 'static':
      return typeof value === 'string' ? value : String(value);
    default:
      return cleanText(value);
  }
}

const SANITIZABLE_CARD_FIELDS: DataField[] = [
  'name', 'role', 'code', 'dob', 'blood', 'contact',
  'address', 'issued', 'valid', 'emergency',
  'custom1', 'custom2', 'custom3',
];

/** Sanitize a single CardData record and count how many field values changed. */
export function sanitizeCardRecord(record: CardData): { record: CardData; cleanedCount: number } {
  const next: CardData = { ...record };
  let cleanedCount = 0;

  for (const field of SANITIZABLE_CARD_FIELDS) {
    const raw = record[field];
    if (raw === undefined) continue;
    const cleaned = sanitizeFieldValue(field, raw);
    if (cleaned !== raw) {
      next[field] = cleaned;
      cleanedCount++;
    }
  }

  return { record: next, cleanedCount };
}

/** Sanitize an array of CardData records and return total cleaned field count. */
export function sanitizeCardList(records: CardData[]): { records: CardData[]; cleanedCount: number } {
  let cleanedCount = 0;
  const sanitized = records.map((rec) => {
    const res = sanitizeCardRecord(rec);
    cleanedCount += res.cleanedCount;
    return res.record;
  });
  return { records: sanitized, cleanedCount };
}

/** Detect whether a raw value contains dirty artifacts (NULL tokens, empty commas, Excel floats). */
export function hasDirtyArtifacts(field: DataField | undefined, raw: unknown): boolean {
  if (raw === undefined || raw === null || raw === '') return false;
  if (field === 'photo' || field === 'fatherPhoto' || field === 'motherPhoto' || field === 'guardianPhoto') {
    return false;
  }
  const str = String(raw);
  return sanitizeFieldValue(field, str) !== str;
}
