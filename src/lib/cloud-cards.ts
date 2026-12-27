/**
 * Phase 2 Firestore Card Subcollection Sync Engine
 * ------------------------------------------------
 * Moves individual CardData records into `users/{userId}/cards/{cardId}` so large
 * batches (600–2,000+ cards) bypass Firestore's 1 MiB single-document limit and
 * sync incrementally (editing 1 card writes 1 document, not all 600).
 *
 * Pure helpers in this file strictly mirror `firestore.rules` (`isValidCard`) and
 * have zero top-level Firebase/DOM imports so they run directly in Node unit tests.
 */

import type { CardData } from '../types/index.ts';
import { PHOTO_SLOT_KEYS } from './photo-slots.ts';

export const FIRESTORE_BATCH_LIMIT = 400; // Safe headroom under Firestore's 500-op batch cap
export const MAX_CARD_IMAGE_CHARS = 500_000;

export const CARD_DOC_ALLOWED_KEYS = [
  'id',
  'name',
  'role',
  'code',
  'dob',
  'blood',
  'contact',
  'address',
  'issued',
  'valid',
  'emergency',
  'photo',
  'fatherPhoto',
  'motherPhoto',
  'guardianPhoto',
  'custom1',
  'custom2',
  'custom3',
  'createdAt',
  'updatedAt',
] as const;

export const CARD_STRING_LIMITS: Partial<Record<keyof CardData, number>> = {
  name: 200,
  role: 200,
  code: 120,
  dob: 60,
  blood: 20,
  contact: 40,
  address: 500,
  issued: 60,
  valid: 60,
  emergency: 40,
  custom1: 500,
  custom2: 500,
  custom3: 500,
};

const VALID_DOC_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:@-]{0,127}$/;
const RASTER_DATA_URI_PREFIXES = [
  'data:image/png;base64,',
  'data:image/jpeg;base64,',
  'data:image/jpg;base64,',
  'data:image/webp;base64,',
  'data:image/gif;base64,',
] as const;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})?$/;

/** Validate whether a string is a legal Firestore document ID under `firestore.rules`. */
export function isValidFirestoreDocId(value: string): boolean {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= 128 &&
    value !== '.' &&
    value !== '..' &&
    VALID_DOC_ID_RE.test(value)
  );
}

/**
 * Convert an arbitrary string into a safe Firestore document ID matching `firestore.rules`.
 * Preserves readable prefixes for easy inspection in the Firebase Console.
 */
export function sanitizeDocId(raw: string | undefined, fallback: string = 'card'): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^A-Za-z0-9._:@-]+/g, '_')
    .replace(/^[^A-Za-z0-9]+/, '')
    .slice(0, 128);
  if (isValidFirestoreDocId(cleaned)) return cleaned;
  const safeFallback = String(fallback || 'card')
    .replace(/[^A-Za-z0-9._:@-]+/g, '_')
    .replace(/^[^A-Za-z0-9]+/, '')
    .slice(0, 120) || 'card';
  return isValidFirestoreDocId(safeFallback) ? safeFallback : 'card';
}

/**
 * Guarantee every card has a unique, rule-valid `id` string without mutating input objects.
 * Uses existing `id` when valid and unique; otherwise derives from `code` or `card_<idx>`.
 */
export function ensureCardIds(cards: CardData[]): CardData[] {
  const used = new Set<string>();
  return cards.map((card, idx) => {
    const existing = typeof card.id === 'string' ? card.id.trim() : '';
    const base = isValidFirestoreDocId(existing)
      ? existing
      : sanitizeDocId(card.code ? `c_${card.code}` : `card_${idx + 1}`, `card_${idx + 1}`);

    let candidate = base;
    let suffix = 2;
    while (used.has(candidate)) {
      const tail = `_${suffix}`;
      candidate = `${base.slice(0, 128 - tail.length)}${tail}`;
      suffix++;
    }
    used.add(candidate);

    if (card.id === candidate) return card;
    return { ...card, id: candidate };
  });
}

/** Check whether an image reference is allowed by `firestore.rules` `isValidCardImageRef`. */
export function isValidCardImageForFirestore(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length > MAX_CARD_IMAGE_CHARS) return false;
  if (value === '') return true;
  if (value.startsWith('https://') && value.length > 8) return true;
  if (value.startsWith('http://') && value.length > 7) return true;
  return RASTER_DATA_URI_PREFIXES.some((prefix) => value.startsWith(prefix) && value.length > prefix.length);
}

/**
 * Build a strict `users/{uid}/cards/{cardId}` payload aligned with `firestore.rules`.
 * - Drops unknown keys so `hasOnly` never rejects a batch.
 * - Truncates text fields to rule maximums.
 * - Strips invalid/SVG/>500KB image refs so a single large photo never blocks syncing 599 others.
 */
export function buildCardDocPayload(
  card: CardData,
  docId: string,
  nowIso: string = new Date().toISOString()
): { payload: Record<string, string>; skippedInlinePhotos: string[] } {
  const safeId = sanitizeDocId(docId, 'card');
  const safeNow = ISO_DATE_RE.test(nowIso) ? nowIso : new Date().toISOString();
  const payload: Record<string, string> = {
    id: safeId,
    name: String(card.name ?? '').slice(0, CARD_STRING_LIMITS.name ?? 200),
    updatedAt: safeNow,
  };

  for (const [key, maxLen] of Object.entries(CARD_STRING_LIMITS)) {
    if (key === 'name' || maxLen === undefined) continue;
    const raw = card[key];
    if (raw === undefined || raw === null) continue;
    const str = String(raw);
    if (str.length > 0) {
      payload[key] = str.slice(0, maxLen);
    }
  }

  const skippedInlinePhotos: string[] = [];
  for (const slot of PHOTO_SLOT_KEYS) {
    const raw = card[slot];
    if (typeof raw !== 'string' || raw.length === 0) continue;
    if (isValidCardImageForFirestore(raw)) {
      payload[slot] = raw;
    } else {
      skippedInlinePhotos.push(slot);
    }
  }

  if (typeof card.createdAt === 'string' && ISO_DATE_RE.test(card.createdAt)) {
    payload.createdAt = card.createdAt;
  }

  return { payload, skippedInlinePhotos };
}

/** Deterministic fingerprint of the Firestore-synced fields of a card (ignores `updatedAt`). */
export function fingerprintCardForSync(card: CardData): string {
  const parts: string[] = [String(card.id ?? '')];
  for (const key of CARD_DOC_ALLOWED_KEYS) {
    if (key === 'id' || key === 'updatedAt' || key === 'createdAt') continue;
    const val = card[key];
    parts.push(`${key}:${typeof val === 'string' ? val : ''}`);
  }
  return parts.join('\x1f');
}

export interface CardDiffResult {
  upserts: CardData[];
  deletes: string[];
}

/**
 * Compute incremental upserts & deletes between two snapshots so editing 1 card
 * out of 600 writes only 1 Firestore document.
 */
export function computeCardDiff(prevCards: CardData[], nextCards: CardData[]): CardDiffResult {
  const prevById = new Map<string, string>();
  for (const card of prevCards) {
    if (typeof card.id === 'string' && card.id) {
      prevById.set(card.id, fingerprintCardForSync(card));
    }
  }

  const upserts: CardData[] = [];
  const nextIds = new Set<string>();
  for (const card of nextCards) {
    const id = typeof card.id === 'string' ? card.id : '';
    if (!id) continue;
    nextIds.add(id);
    const prevFp = prevById.get(id);
    if (prevFp === undefined || prevFp !== fingerprintCardForSync(card)) {
      upserts.push(card);
    }
  }

  const deletes: string[] = [];
  for (const prevId of prevById.keys()) {
    if (!nextIds.has(prevId)) {
      deletes.push(prevId);
    }
  }

  return { upserts, deletes };
}

/** Partition an array into chunks of at most `size` items. */
export function chunkItems<T>(items: T[], size: number = FIRESTORE_BATCH_LIMIT): T[][] {
  const safeSize = Math.max(1, Math.floor(size));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    chunks.push(items.slice(i, i + safeSize));
  }
  return chunks;
}

/** Detect errors caused by unprovisioned billing/DB, missing rules, offline mode, or permissions. */
export function isCloudUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: unknown; message?: unknown; status?: unknown };
  const code = typeof e.code === 'string' ? e.code.toLowerCase() : '';
  const msg = typeof e.message === 'string' ? e.message.toLowerCase() : '';
  const status = typeof e.status === 'number' ? e.status : 0;

  if (status === 403 || status === 404 || status === 503) return true;
  const knownCodes = [
    'permission-denied',
    'failed-precondition',
    'unavailable',
    'unauthenticated',
    'resource-exhausted',
    'storage/unauthorized',
    'storage/object-not-found',
    'storage/bucket-not-found',
    'storage/quota-exceeded',
  ];
  if (knownCodes.some((k) => code === k || code.endsWith(k))) return true;
  return (
    msg.includes('requires billing') ||
    msg.includes('database (default) does not exist') ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('client is offline')
  );
}

/** Merge remote subcollection cards with local IndexedDB cards non-destructively. */
export function mergeRemoteAndLocalCards(
  remoteCards: CardData[],
  localCards: CardData[],
  defaultCard: CardData
): CardData[] {
  if (remoteCards.length > 0) {
    return ensureCardIds(remoteCards);
  }
  const hasRealLocalCards =
    Array.isArray(localCards) &&
    localCards.length > 0 &&
    !(localCards.length === 1 && localCards[0]?.code === 'DEMO-001');
  if (hasRealLocalCards) {
    return ensureCardIds(localCards);
  }
  return ensureCardIds([defaultCard]);
}

export interface BatchWriteOp {
  type: 'set' | 'delete';
  cardId: string;
  payload?: Record<string, string>;
}

export interface CardSyncResult {
  status: 'synced' | 'local-only' | 'error';
  written: number;
  deleted: number;
  skippedPhotos: number;
  syncedCards: CardData[];
  error?: unknown;
}

export interface CardSyncDeps {
  commitOps: (userId: string, ops: BatchWriteOp[]) => Promise<void>;
  prepareCard?: (userId: string, card: CardData) => Promise<CardData>;
  now?: () => string;
}

/**
 * Diff and commit changed cards to `users/{userId}/cards/{cardId}` in safe batches.
 * Accepts injectable `deps` so unit tests run cleanly without touching live Firebase.
 */
export async function syncCardsWithDeps(
  userId: string,
  prevCards: CardData[],
  nextCards: CardData[],
  deps: CardSyncDeps
): Promise<CardSyncResult> {
  const normalizedPrev = ensureCardIds(prevCards);
  const normalizedNext = ensureCardIds(nextCards);
  const { upserts, deletes } = computeCardDiff(normalizedPrev, normalizedNext);

  if (upserts.length === 0 && deletes.length === 0) {
    return {
      status: 'synced',
      written: 0,
      deleted: 0,
      skippedPhotos: 0,
      syncedCards: normalizedNext,
    };
  }

  const nowIso = deps.now ? deps.now() : new Date().toISOString();
  const preparedById = new Map<string, CardData>();
  const ops: BatchWriteOp[] = [];
  let skippedPhotos = 0;

  try {
    for (const rawCard of upserts) {
      const prepared = deps.prepareCard ? await deps.prepareCard(userId, rawCard) : rawCard;
      const docId = sanitizeDocId(prepared.id, 'card');
      const cardWithId = prepared.id === docId ? prepared : { ...prepared, id: docId };
      preparedById.set(docId, cardWithId);

      const { payload, skippedInlinePhotos } = buildCardDocPayload(cardWithId, docId, nowIso);
      skippedPhotos += skippedInlinePhotos.length;
      ops.push({ type: 'set', cardId: docId, payload });
    }

    for (const cardId of deletes) {
      ops.push({ type: 'delete', cardId: sanitizeDocId(cardId, 'card') });
    }

    const chunks = chunkItems(ops, FIRESTORE_BATCH_LIMIT);
    for (const chunk of chunks) {
      await deps.commitOps(userId, chunk);
    }

    const mergedSynced = normalizedNext.map((c) => preparedById.get(c.id || '') || c);
    return {
      status: 'synced',
      written: upserts.length,
      deleted: deletes.length,
      skippedPhotos,
      syncedCards: mergedSynced,
    };
  } catch (err) {
    return {
      status: isCloudUnavailableError(err) ? 'local-only' : 'error',
      written: 0,
      deleted: 0,
      skippedPhotos,
      syncedCards: normalizedNext,
      error: err,
    };
  }
}

/** Commit batched writes to Firestore `users/{userId}/cards/{cardId}`. */
async function commitFirestoreCardOps(userId: string, ops: BatchWriteOp[]): Promise<void> {
  const [{ writeBatch, doc }, { db }] = await Promise.all([
    import('firebase/firestore'),
    import('./firebase'),
  ]);
  const batch = writeBatch(db);
  for (const op of ops) {
    const ref = doc(db, 'users', userId, 'cards', op.cardId);
    if (op.type === 'set' && op.payload) {
      batch.set(ref, op.payload, { merge: true });
    } else if (op.type === 'delete') {
      batch.delete(ref);
    }
  }
  await batch.commit();
}

/** Load all cards from `users/{userId}/cards` with graceful local-only fallback. */
export async function loadCardsFromFirestore(userId: string): Promise<{
  status: 'synced' | 'local-only' | 'error';
  cards: CardData[];
  error?: unknown;
}> {
  if (!userId) return { status: 'local-only', cards: [] };
  try {
    const [{ collection, getDocs }, { db }] = await Promise.all([
      import('firebase/firestore'),
      import('./firebase'),
    ]);
    const snap = await getDocs(collection(db, 'users', userId, 'cards'));
    const cards: CardData[] = [];
    snap.forEach((d) => {
      const data = d.data() as CardData;
      cards.push({ ...data, id: data.id || d.id });
    });
    return { status: 'synced', cards: ensureCardIds(cards) };
  } catch (err) {
    return {
      status: isCloudUnavailableError(err) ? 'local-only' : 'error',
      cards: [],
      error: err,
    };
  }
}

/** Default Firestore-backed runner for incremental card subcollection sync. */
export async function syncCardsToFirestore(
  userId: string,
  prevCards: CardData[],
  nextCards: CardData[],
  prepareCard?: (userId: string, card: CardData) => Promise<CardData>
): Promise<CardSyncResult> {
  return syncCardsWithDeps(userId, prevCards, nextCards, {
    commitOps: commitFirestoreCardOps,
    prepareCard,
  });
}
