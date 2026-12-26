import type { PhotoSlotKey, CardData } from '../types/index.ts';

export interface PhotoSlotDef {
  key: PhotoSlotKey;
  label: string;
  shortLabel: string;
  /** Filename/column tokens (lowercased) that identify this slot relative to the student ID code */
  tokens: string[];
  /** Folder names (lowercased) that identify this slot when uploading a nested directory */
  folderNames: string[];
}

/**
 * Single source of truth for per-record photo slots.
 * To add a new per-card photo slot (e.g. second guardian, spouse, ID proof),
 * add one entry here and extend `PhotoSlotKey` in `src/types/index.ts`.
 */
export const PHOTO_SLOTS: PhotoSlotDef[] = [
  {
    key: 'photo',
    label: 'Student / Person Photo',
    shortLabel: 'Photo',
    tokens: ['student', 'person', 'self', 'photo', 'profile'],
    folderNames: ['student', 'students', 'person', 'photo', 'photos', 'self', 'profile'],
  },
  {
    key: 'fatherPhoto',
    label: 'Father Photo',
    shortLabel: 'Father',
    tokens: ['father', 'dad', 'papa', 'f'],
    folderNames: ['father', 'fathers', 'dad', 'papa'],
  },
  {
    key: 'motherPhoto',
    label: 'Mother Photo',
    shortLabel: 'Mother',
    tokens: ['mother', 'mom', 'mama', 'm'],
    folderNames: ['mother', 'mothers', 'mom', 'mama'],
  },
  {
    key: 'guardianPhoto',
    label: 'Guardian Photo',
    shortLabel: 'Guardian',
    tokens: ['guardian', 'parent', 'g'],
    folderNames: ['guardian', 'guardians', 'parent', 'parents'],
  },
];

export const PHOTO_SLOT_KEYS: PhotoSlotKey[] = PHOTO_SLOTS.map((s) => s.key);

export function isPhotoSlot(value: unknown): value is PhotoSlotKey {
  return typeof value === 'string' && PHOTO_SLOT_KEYS.includes(value as PhotoSlotKey);
}

/** Read a per-record photo URL/base64 string safely. */
export function getCardPhotoValue(cardData: CardData | undefined, slot: PhotoSlotKey): string | undefined {
  return cardData?.[slot] || undefined;
}

export interface PhotoMatchResult {
  cardIndex: number;
  slot: PhotoSlotKey;
}

const SEP_CHARS = ['_', '-', ' ', '.'];

function stripExtension(name: string): string {
  return name.replace(/\.[^/.]+$/, '').trim().toLowerCase();
}

/**
 * Match a local photo file (with optional relative folder path) to a card index + photo slot.
 *
 * Supported zero-config naming conventions (case-insensitive):
 * 1. Exact ID match: `IE0213.jpg` -> `{ slot: 'photo' }`
 * 2. Folder-based: `father/IE0213.jpg`, `mother/IE0213.jpg`, `student/IE0213.jpg`
 * 3. Suffix-based: `IE0213_father.jpg`, `IE0213-mother.png`, `IE0213_f.jpg`, `IE0213_m.jpg`
 * 4. Prefix-based: `father_IE0213.jpg`, `mother-IE0213.png`
 */
export function matchPhotoFilename(
  fileName: string,
  codeMap: Map<string, number>,
  relativePath?: string
): PhotoMatchResult | null {
  const stem = stripExtension(fileName);
  if (!stem) return null;

  // 1. Check subfolder hint first (e.g. "father/IE0213.jpg")
  if (relativePath && relativePath.includes('/')) {
    const folders = relativePath
      .toLowerCase()
      .split('/')
      .slice(0, -1)
      .filter(Boolean);
    const exactIdx = codeMap.get(stem);
    if (exactIdx !== undefined) {
      for (let i = folders.length - 1; i >= 0; i--) {
        const folder = folders[i];
        const matchedSlot = PHOTO_SLOTS.find((s) => s.folderNames.includes(folder));
        if (matchedSlot) {
          return { cardIndex: exactIdx, slot: matchedSlot.key };
        }
      }
      return { cardIndex: exactIdx, slot: 'photo' };
    }
  }

  // 2. Exact code match (e.g. "IE0213.jpg" -> student photo)
  const directIdx = codeMap.get(stem);
  if (directIdx !== undefined) {
    return { cardIndex: directIdx, slot: 'photo' };
  }

  // 3. Suffix match: "<code ><sep><token>" (e.g. "IE0213_father", "I-17-11565_m")
  //    Try longest tokens first so "father" always beats "f"
  for (const sep of SEP_CHARS) {
    const sepIdx = stem.lastIndexOf(sep);
    if (sepIdx <= 0 || sepIdx === stem.length - 1) continue;
    const base = stem.slice(0, sepIdx).trim();
    const token = stem.slice(sepIdx + 1).trim();
    const cardIdx = codeMap.get(base);
    if (cardIdx !== undefined) {
      const slotDef = PHOTO_SLOTS.find((s) => s.tokens.includes(token));
      if (slotDef) {
        return { cardIndex: cardIdx, slot: slotDef.key };
      }
    }
  }

  // 4. Prefix match: "<token><sep><code>" (e.g. "father_IE0213")
  for (const sep of SEP_CHARS) {
    const sepIdx = stem.indexOf(sep);
    if (sepIdx <= 0 || sepIdx === stem.length - 1) continue;
    const token = stem.slice(0, sepIdx).trim();
    const base = stem.slice(sepIdx + 1).trim();
    const cardIdx = codeMap.get(base);
    if (cardIdx !== undefined) {
      const slotDef = PHOTO_SLOTS.find((s) => s.tokens.includes(token));
      if (slotDef) {
        return { cardIndex: cardIdx, slot: slotDef.key };
      }
    }
  }

  return null;
}

/**
 * Determine whether a string is a fetchable HTTP/HTTPS/protocol-relative image URL.
 */
export function isRemotePhotoUrl(val: unknown): val is string {
  return (
    typeof val === 'string' &&
    (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('//'))
  );
}

export function normalizePhotoUrl(val: string): string {
  return val.startsWith('//') ? `https:${val}` : val;
}
