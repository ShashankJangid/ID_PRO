/**
 * Phase 2 Storage Adapter Foundation
 * Decouples card/org media storage from Base64 Firestore documents so ID Card Studio
 * can seamlessly move photos, logos, signatures, and backgrounds to Firebase Cloud Storage
 * (eliminating the 900 KB Firestore document ceiling) without changing UI components.
 *
 * Uses lazy imports for `./firebase` so pure helpers and fallback logic can be unit-tested
 * directly in Node without initializing Firebase or reading browser globals.
 */

import type { CardData } from '../types/index.ts';
import { PHOTO_SLOT_KEYS } from './photo-slots.ts';

export type AssetCategory = 'photos' | 'logos' | 'signatures' | 'backgrounds' | 'exports';

export interface StoredAssetRef {
  /** HTTPS download URL (cloud) or data URL (local fallback) */
  url: string;
  /** Whether the asset is already persisted remotely */
  isRemote: boolean;
  /** Storage path for lifecycle cleanup */
  path?: string;
  /** True when cloud upload was unavailable and the adapter fell back locally */
  fallbackUsed?: boolean;
}

export interface StorageAdapter {
  readonly mode: 'local-data-url' | 'firebase-storage';
  saveImage(
    userId: string | null,
    category: AssetCategory,
    fileName: string,
    dataUrlOrBlob: string | Blob
  ): Promise<StoredAssetRef>;
}

/** Convert an arbitrary filename into a safe Cloud Storage basename. */
export function sanitizeAssetFileName(fileName: string, fallbackExt: string = 'webp'): string {
  const baseName = String(fileName || '').trim().split(/[\\/]/).pop() || '';
  const cleaned = baseName
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^\.+/, '')
    .replace(/\.{2,}/g, '.')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  if (cleaned && cleaned !== '.') return cleaned;
  return `asset_${Date.now()}.${fallbackExt}`;
}

/** True when a string is an inline `data:image/...` payload rather than an HTTPS URL. */
export function isInlineImageDataUrl(value: unknown): value is string {
  return typeof value === 'string' && /^data:image\/[a-zA-Z0-9+.-]+;base64,/i.test(value);
}

/** True when a string is already stored at a remote HTTP(S) URL. */
export function isRemoteHttpUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\//i.test(value);
}

/** Convert a data:image/... URL into a Blob for Cloud Storage upload. */
export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return await res.blob();
}

/** Infer a file extension from a data URL MIME type. */
export function getImageExtensionFromDataUrl(dataUrl: string): string {
  const match = dataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,/i);
  if (!match) return 'webp';
  const subtype = match[1].toLowerCase();
  if (subtype === 'jpeg') return 'jpg';
  if (subtype === 'svg+xml') return 'svg';
  return subtype;
}

/**
 * Local Data-URL adapter (default while Firebase Blaze billing / rules are not deployed;
 * works offline inside IndexedDB).
 */
export const localDataUrlAdapter: StorageAdapter = {
  mode: 'local-data-url',
  async saveImage(_userId, _category, _fileName, dataUrlOrBlob) {
    if (typeof dataUrlOrBlob === 'string') {
      return { url: dataUrlOrBlob, isRemote: isRemoteHttpUrl(dataUrlOrBlob) };
    }
    const url = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error || new Error('Failed to read blob'));
      reader.readAsDataURL(dataUrlOrBlob);
    });
    return { url, isRemote: false };
  },
};

/**
 * Phase 2 Firebase Cloud Storage adapter.
 * Stores assets under `users/{userId}/{category}/{safeName}` and returns short
 * HTTPS URLs suitable for Firestore subcollections (`users/{uid}/cards/{cardId}`).
 * Automatically falls back to `localDataUrlAdapter` if unauthenticated or if Cloud
 * Storage is unavailable / billing is disabled.
 */
export const firebaseStorageAdapter: StorageAdapter = {
  mode: 'firebase-storage',
  async saveImage(userId, category, fileName, dataUrlOrBlob) {
    if (!userId) {
      const local = await localDataUrlAdapter.saveImage(userId, category, fileName, dataUrlOrBlob);
      return { ...local, fallbackUsed: true };
    }
    const ext = typeof dataUrlOrBlob === 'string'
      ? getImageExtensionFromDataUrl(dataUrlOrBlob)
      : 'webp';
    const safeName = sanitizeAssetFileName(fileName, ext);
    const path = `${category}/${safeName}`;

    try {
      const { uploadAssetToStorage } = await import('./firebase');
      const blob = typeof dataUrlOrBlob === 'string'
        ? await dataUrlToBlob(dataUrlOrBlob)
        : dataUrlOrBlob;
      const url = await uploadAssetToStorage(userId, blob, path);
      return { url, isRemote: true, path: `users/${userId}/${path}` };
    } catch (err) {
      console.warn('Cloud Storage upload unavailable; keeping asset locally:', err);
      const local = await localDataUrlAdapter.saveImage(userId, category, fileName, dataUrlOrBlob);
      return { ...local, fallbackUsed: true };
    }
  },
};

function readViteEnvFlag(key: string): boolean {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    return env?.[key] === 'true';
  } catch {
    return false;
  }
}

/**
 * Toggle via `VITE_ENABLE_CLOUD_STORAGE=true` once `storage.rules` and Blaze billing
 * are deployed in Firebase Console. Defaults to `false` for zero-cost local mode.
 */
export const CLOUD_STORAGE_ENABLED = readViteEnvFlag('VITE_ENABLE_CLOUD_STORAGE');

/** Check dynamically whether Cloud Storage uploads are enabled. */
export function isCloudStorageEnabled(): boolean {
  return readViteEnvFlag('VITE_ENABLE_CLOUD_STORAGE');
}

/**
 * Check whether Firestore card subcollection sync (`users/{uid}/cards/{cardId}`) is
 * forced on even below 900 KB. Above 900 KB it activates automatically.
 */
export function isCloudSubcollectionEnabled(): boolean {
  return readViteEnvFlag('VITE_ENABLE_CARD_SUBCOLLECTION_SYNC');
}

export function getActiveStorageAdapter(): StorageAdapter {
  return isCloudStorageEnabled() ? firebaseStorageAdapter : localDataUrlAdapter;
}

/**
 * Upload any inline Base64 photo slots on a CardData record using the given adapter.
 * Already-HTTPS URLs and empty slots are skipped cleanly (idempotent).
 */
export async function uploadCardPhotoSlots(
  userId: string | null,
  card: CardData,
  adapter: StorageAdapter = getActiveStorageAdapter()
): Promise<CardData> {
  if (!userId || adapter.mode === 'local-data-url') return card;

  let nextCard: CardData | null = null;
  const safeBase = sanitizeAssetFileName(card.id || card.code || 'card', 'webp').replace(/\.[^.]+$/, '');

  for (const slot of PHOTO_SLOT_KEYS) {
    const val = card[slot];
    if (!isInlineImageDataUrl(val)) continue;
    const ext = getImageExtensionFromDataUrl(val);
    const ref = await adapter.saveImage(userId, 'photos', `${safeBase}_${slot}.${ext}`, val);
    if (ref.isRemote && ref.url !== val) {
      if (!nextCard) nextCard = { ...card };
      nextCard[slot] = ref.url;
    }
  }

  return nextCard ?? card;
}
