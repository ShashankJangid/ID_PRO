import { create } from 'zustand';
import { persist, createJSONStorage, type StateStorage } from 'zustand/middleware';
import type {
  CardTemplate, Organization, CardData, ColumnMapping,
  AppTab, ExportFormat, DataField,
} from '@/types';
import { doc, setDoc, deleteDoc, getDoc, getDocs, collection } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { autoFitTemplate } from '@/lib/templateAutoFit';
import { clampCardDimension, isSafeCanvaEmbedUrl, sanitizeJsonObject } from '@/lib/format-utils';
import { suggestMappings } from '@/lib/column-mapping';
import {
  ensureCardIds,
  isCloudUnavailableError,
  isValidFirestoreDocId,
  loadCardsFromFirestore,
  mergeRemoteAndLocalCards,
  sanitizeDocId,
  syncCardsToFirestore,
} from '@/lib/cloud-cards';
import {
  getActiveStorageAdapter,
  isCloudSubcollectionEnabled,
  uploadCardPhotoSlots,
} from '@/lib/storage-adapter';
export { suggestMappings };

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'local-only' | 'error';

interface AppState {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  organization: Organization;
  updateOrganization: (org: Partial<Organization>) => void;
  hasSetup: boolean;
  setHasSetup: (v: boolean) => void;
  templates: CardTemplate[];
  activeTemplateId: string | null;
  addTemplate: (t: CardTemplate) => void;
  updateTemplate: (id: string, t: Partial<CardTemplate>) => void;
  deleteTemplate: (id: string) => void;
  setActiveTemplate: (id: string) => void;
  getActiveTemplate: () => CardTemplate | undefined;
  cardDataList: CardData[];
  activeCardIndex: number;
  setCardDataList: (list: CardData[]) => void;
  addCardData: (data: CardData) => void;
  updateActiveCard: (data: Partial<CardData>) => void;
  setActiveCardIndex: (idx: number) => void;
  getActiveCard: () => CardData | undefined;
  columnMappings: ColumnMapping[];
  setColumnMappings: (m: ColumnMapping[]) => void;
  exportFormat: ExportFormat;
  setExportFormat: (f: ExportFormat) => void;
  isExporting: boolean;
  setIsExporting: (v: boolean) => void;
  exportProgress: number;
  setExportProgress: (p: number) => void;
  designerSide: 'front' | 'back';
  setDesignerSide: (s: 'front' | 'back') => void;
  selectedElementId: string | null;
  setSelectedElementId: (id: string | null) => void;
  zoom: number;
  setZoom: (z: number) => void;
  showHelp: boolean;
  setShowHelp: (v: boolean) => void;
  toast: { message: string; type: 'success' | 'error' | 'info' } | null;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  clearToast: () => void;
  darkMode: boolean;
  setDarkMode: (v: boolean) => void;
  themeColor: string;
  setThemeColor: (color: string) => void;
  themeGradientColor: string;
  setThemeGradientColor: (color: string) => void;
  cloudSyncStatus: CloudSyncStatus;
  exportFullProjectBackup: () => void;
  importFullProjectBackup: (jsonData: string) => boolean;
}

const defaultOrg: Organization = {
  name: '',
  tagline: '',
  primaryColor: '#1a5c2a',
  secondaryColor: '#2e7d32',
  accentColor: '#f9c623',
  brandColorsEnabled: true,
  logos: [],
  signatures: [],
  assets: [],
  signature1Label: 'Admin',
  signature2Label: 'Principal',
  customFields: [],
  defaultQRFields: ['name', 'role', 'code'],
};

const defaultCardData: CardData = {
  name: 'Sample Name', role: 'Designation', code: 'DEMO-001',
  dob: '01-01-2000', blood: 'A+', contact: '+91-XXXXXXXXXX',
  address: '123 Innovation Way, Tech City', issued: '01-06-2025',
  valid: '31-05-2026', emergency: '+91-XXXXXXXXXX',
};

let cachedIDBPromise: Promise<IDBDatabase> | null = null;

const getIDBDatabase = (): Promise<IDBDatabase> => {
  if (cachedIDBPromise) return cachedIDBPromise;
  cachedIDBPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open('idcard-studio-db', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('keyval')) {
        db.createObjectStore('keyval');
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => { cachedIDBPromise = null; };
      db.onversionchange = () => {
        db.close();
        cachedIDBPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      cachedIDBPromise = null;
      reject(request.error);
    };
  });
  return cachedIDBPromise;
};

const idbStorage: StateStorage = {
  getItem: async (name: string): Promise<string | null> => {
    try {
      const db = await getIDBDatabase();
      const value = await new Promise<string | null>((resolve, reject) => {
        const tx = db.transaction('keyval', 'readonly');
        const store = tx.objectStore('keyval');
        const req = store.get(name);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
      // Migrate from localStorage if not found in IndexedDB
      if (value === null) {
        const localValue = localStorage.getItem(name);
        if (localValue !== null) {
          // Migrate localStorage → IndexedDB (silent)
          await idbStorage.setItem(name, localValue);
          localStorage.removeItem(name);
          return localValue;
        }
      }

      // If guest store is not found, check if old global key 'idcard-studio-storage' exists in IndexedDB and migrate it
      if (value === null && name === 'idcard-studio-storage-guest') {
        const oldVal = await new Promise<string | null>((resolve) => {
          const tx = db.transaction('keyval', 'readonly');
          const store = tx.objectStore('keyval');
          const req = store.get('idcard-studio-storage');
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        });
        if (oldVal !== null) {
          // Migrate old global storage to guest storage (silent)
          await idbStorage.setItem(name, oldVal);
          const tx = db.transaction('keyval', 'readwrite');
          const store = tx.objectStore('keyval');
          store.delete('idcard-studio-storage');
          return oldVal;
        }
      }
      return value;
    } catch (e) {
      console.warn('IndexedDB getItem failed, falling back to localStorage:', e);
      return localStorage.getItem(name);
    }
  },
  setItem: async (name: string, value: string): Promise<void> => {
    try {
      const db = await getIDBDatabase();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('keyval', 'readwrite');
        const store = tx.objectStore('keyval');
        const req = store.put(value, name);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      console.warn('IndexedDB setItem failed, falling back to localStorage:', e);
      try {
        localStorage.setItem(name, value);
      } catch (err) {
        console.error('LocalStorage quota exceeded on fallback:', err);
      }
    }
  },
  removeItem: async (name: string): Promise<void> => {
    try {
      const db = await getIDBDatabase();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('keyval', 'readwrite');
        const store = tx.objectStore('keyval');
        const req = store.delete(name);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      console.warn('IndexedDB removeItem failed, falling back to localStorage:', e);
      localStorage.removeItem(name);
    }
  },
};

// ─── Firestore Cloud Sync Helpers ─────────────────────────────
const sanitizeForFirestore = (obj: any): any => {
  if (!obj) return obj;
  return JSON.parse(JSON.stringify(obj));
};

const saveTemplateToFirestore = async (userId: string, template: CardTemplate) => {
  if (!userId || !template || template.isBuiltIn || auth.currentUser?.uid !== userId) return;
  const safeTemplateId = isValidFirestoreDocId(template.id)
    ? template.id
    : sanitizeDocId(template.id, 'tpl');
  try {
    const docRef = doc(db, 'users', userId, 'templates', safeTemplateId);
    const dataToSave = sanitizeForFirestore({
      ...template,
      id: safeTemplateId,
      updatedAt: new Date().toISOString(),
    });
    await setDoc(docRef, dataToSave);
  } catch (e) {
    if (isCloudUnavailableError(e)) {
      useAppStore.setState({ cloudSyncStatus: 'local-only' });
      return;
    }
    console.error('Error saving template to Firestore:', e);
  }
};

const deleteTemplateFromFirestore = async (userId: string, templateId: string) => {
  if (!userId || !templateId || auth.currentUser?.uid !== userId) return;
  try {
    const docRef = doc(db, 'users', userId, 'templates', templateId);
    await deleteDoc(docRef);
  } catch (e) {
    if (!isCloudUnavailableError(e)) {
      console.error('Error deleting template from Firestore:', e);
    }
  }
};

const FIRESTORE_SAFE_DOC_BYTES = 900_000; // Leave headroom under Firestore's 1 MiB limit

let lastSyncedCards: CardData[] = [];
let cardSubcollectionActive = false;
let latestSyncGen = 0;

const getUtf8ByteLength = (str: string): number => {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str).length;
  return str.length;
};

let lastOversizeToastAt = 0;

function createCancellableDebounce<T extends (...args: any[]) => void>(func: T, wait: number) {
  let timeout: ReturnType<typeof setTimeout> | null = null;
  const wrapped = (...args: Parameters<T>) => {
    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(() => {
      timeout = null;
      func(...args);
    }, wait);
  };
  wrapped.cancel = () => {
    if (timeout) {
      clearTimeout(timeout);
      timeout = null;
    }
  };
  return wrapped;
}

const saveFullStateToFirestore = async (userId: string, partialOverrides?: any) => {
  if (!userId || auth.currentUser?.uid !== userId) return;
  const myGen = ++latestSyncGen;
  try {
    const currentState = useAppStore.getState();
    const state = { ...currentState, ...partialOverrides };
    const normalizedCards = ensureCardIds(Array.isArray(state.cardDataList) ? state.cardDataList : []);
    const docRef = doc(db, 'users', userId);
    const dataToSave = sanitizeForFirestore({
      organization: state.organization,
      hasSetup: state.hasSetup,
      cardDataList: normalizedCards,
      activeTemplateId: state.activeTemplateId,
      columnMappings: state.columnMappings,
      exportFormat: state.exportFormat,
      darkMode: state.darkMode,
      themeColor: state.themeColor,
      themeGradientColor: state.themeGradientColor,
      updatedAt: new Date().toISOString(),
    });
    const byteSize = getUtf8ByteLength(JSON.stringify(dataToSave));
    const useSubcollection =
      byteSize > FIRESTORE_SAFE_DOC_BYTES || isCloudSubcollectionEnabled() || cardSubcollectionActive;

    useAppStore.setState({ cloudSyncStatus: 'syncing' });

    if (useSubcollection) {
      // Phase 2: Keep parent user doc compact and incrementally sync cards to `users/{uid}/cards`
      const compactData = sanitizeForFirestore({
        organization: state.organization,
        hasSetup: state.hasSetup,
        activeTemplateId: state.activeTemplateId,
        columnMappings: state.columnMappings,
        exportFormat: state.exportFormat,
        darkMode: state.darkMode,
        themeColor: state.themeColor,
        themeGradientColor: state.themeGradientColor,
        updatedAt: new Date().toISOString(),
      });
      await setDoc(docRef, compactData, { merge: true });
      if (auth.currentUser?.uid !== userId || myGen !== latestSyncGen) return;

      const adapter = getActiveStorageAdapter();
      const prevById = new Map(normalizedCards.map((c) => [c.id, c]));
      const syncRes = await syncCardsToFirestore(
        userId,
        lastSyncedCards,
        normalizedCards,
        adapter.mode === 'firebase-storage'
          ? (uid, card) => uploadCardPhotoSlots(uid, card, adapter)
          : undefined
      );
      if (auth.currentUser?.uid !== userId || myGen !== latestSyncGen) return;

      if (syncRes.status === 'synced') {
        cardSubcollectionActive = true;
        lastSyncedCards = syncRes.syncedCards;
        useAppStore.setState({ cloudSyncStatus: 'synced' });

        // If Cloud Storage replaced inline Base64 photos with HTTPS URLs, patch only unchanged slots
        if (adapter.mode === 'firebase-storage') {
          const urlById = new Map(syncRes.syncedCards.map((c) => [c.id, c]));
          const live = useAppStore.getState().cardDataList;
          let changed = false;
          const patched = live.map((c) => {
            const updated = c.id ? urlById.get(c.id) : undefined;
            const snapshot = c.id ? prevById.get(c.id) : undefined;
            if (!updated || !snapshot) return c;
            let nextCard: CardData | null = null;
            for (const slot of ['photo', 'fatherPhoto', 'motherPhoto', 'guardianPhoto'] as const) {
              if (updated[slot] !== snapshot[slot] && c[slot] === snapshot[slot]) {
                if (!nextCard) nextCard = { ...c };
                nextCard[slot] = updated[slot];
              }
            }
            if (nextCard) {
              changed = true;
              return nextCard;
            }
            return c;
          });
          if (changed) useAppStore.setState({ cardDataList: patched });
        }

        if (syncRes.skippedPhotos > 0) {
          const now = Date.now();
          if (now - lastOversizeToastAt > 15_000) {
            lastOversizeToastAt = now;
            useAppStore.getState().showToast(
              `Synced ${normalizedCards.length} cards to cloud. ${syncRes.skippedPhotos} large photo(s) kept locally until Cloud Storage is enabled.`,
              'info'
            );
          }
        }
      } else {
        useAppStore.setState({ cloudSyncStatus: syncRes.status });
        const now = Date.now();
        if (now - lastOversizeToastAt > 15_000) {
          lastOversizeToastAt = now;
          useAppStore.getState().showToast(
            'Card data exceeds cloud sync limit (1MB) — kept safely on this device.',
            'info'
          );
        }
      }
      return;
    }

    await setDoc(docRef, dataToSave, { merge: true });
    if (auth.currentUser?.uid !== userId || myGen !== latestSyncGen) return;
    lastSyncedCards = normalizedCards;
    useAppStore.setState({ cloudSyncStatus: 'synced' });
  } catch (e) {
    if (isCloudUnavailableError(e)) {
      if (auth.currentUser?.uid === userId && myGen === latestSyncGen) {
        useAppStore.setState({ cloudSyncStatus: 'local-only' });
      }
      return;
    }
    console.error('Error saving user state to Firestore:', e);
    if (auth.currentUser?.uid === userId && myGen === latestSyncGen) {
      useAppStore.setState({ cloudSyncStatus: 'error' });
    }
  }
};

const debouncedSaveFullStateToFirestore = createCancellableDebounce(saveFullStateToFirestore, 800);

let sessionIsDirty = false;

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      activeTab: 'dashboard',
      setActiveTab: (tab) => set({ activeTab: tab }),
      organization: defaultOrg,
      updateOrganization: (org) =>
        set((state) => {
          sessionIsDirty = true;
          const newOrg = { ...state.organization, ...org };
          const userId = auth.currentUser?.uid;
          if (userId) {
            debouncedSaveFullStateToFirestore(userId, { organization: newOrg });
          }
          return { organization: newOrg };
        }),
      hasSetup: false,
      setHasSetup: (v) =>
        set(() => {
          sessionIsDirty = true;
          const userId = auth.currentUser?.uid;
          if (userId) {
            saveFullStateToFirestore(userId, { hasSetup: v });
          }
          return { hasSetup: v };
        }),
      templates: [],
      activeTemplateId: null,
      addTemplate: (t) =>
        set((state) => {
          sessionIsDirty = true;
          const fitted = autoFitTemplate(t);
          const userId = auth.currentUser?.uid;
          if (userId) {
            saveTemplateToFirestore(userId, fitted);
            saveFullStateToFirestore(userId, { activeTemplateId: fitted.id });
          }
          return { templates: [...state.templates, fitted], activeTemplateId: fitted.id };
        }),
      updateTemplate: (id, updates) =>
        set((state) => {
          sessionIsDirty = true;
          const newTemplates = state.templates.map((t) => {
            if (t.id === id) {
              const updated = autoFitTemplate({ ...t, ...updates });
              const userId = auth.currentUser?.uid;
              if (userId) {
                saveTemplateToFirestore(userId, updated);
              }
              return updated;
            }
            return t;
          });
          return { templates: newTemplates };
        }),
      deleteTemplate: (id) =>
        set((state) => {
          sessionIsDirty = true;
          const userId = auth.currentUser?.uid;
          if (userId) {
            deleteTemplateFromFirestore(userId, id);
          }
          const nextActiveId = state.activeTemplateId === id ? null : state.activeTemplateId;
          const nextTemplates = state.templates.filter((t) => t.id !== id);
          if (userId && state.activeTemplateId === id) {
            saveFullStateToFirestore(userId, { activeTemplateId: nextActiveId });
          }
          return {
            templates: nextTemplates,
            activeTemplateId: nextActiveId,
          };
        }),
      setActiveTemplate: (id) =>
        set(() => {
          const userId = auth.currentUser?.uid;
          if (userId) {
            saveFullStateToFirestore(userId, { activeTemplateId: id });
          }
          return { activeTemplateId: id };
        }),
      getActiveTemplate: () => {
        const { templates, activeTemplateId } = get();
        return templates.find((t) => t.id === activeTemplateId);
      },
      cardDataList: [defaultCardData],
      activeCardIndex: 0,
      setCardDataList: (list) =>
        set(() => {
          sessionIsDirty = true;
          const normalized = ensureCardIds(list);
          const userId = auth.currentUser?.uid;
          if (userId) {
            debouncedSaveFullStateToFirestore(userId, { cardDataList: normalized });
          }
          return { cardDataList: normalized, activeCardIndex: 0 };
        }),
      addCardData: (data) =>
        set((state) => {
          sessionIsDirty = true;
          const newList = ensureCardIds([...state.cardDataList, data]);
          const userId = auth.currentUser?.uid;
          if (userId) {
            debouncedSaveFullStateToFirestore(userId, { cardDataList: newList });
          }
          return { cardDataList: newList };
        }),
      updateActiveCard: (data) =>
        set((state) => {
          sessionIsDirty = true;
          const list = [...state.cardDataList];
          if (list[state.activeCardIndex]) {
            list[state.activeCardIndex] = { ...list[state.activeCardIndex], ...data };
          }
          const userId = auth.currentUser?.uid;
          if (userId) {
            debouncedSaveFullStateToFirestore(userId, { cardDataList: list });
          }
          return { cardDataList: list };
        }),
      setActiveCardIndex: (idx) => set({ activeCardIndex: idx }),
      getActiveCard: () => {
        const { cardDataList, activeCardIndex } = get();
        return cardDataList[activeCardIndex];
      },
      columnMappings: [],
      setColumnMappings: (m) =>
        set(() => {
          sessionIsDirty = true;
          const userId = auth.currentUser?.uid;
          if (userId) {
            saveFullStateToFirestore(userId, { columnMappings: m });
          }
          return { columnMappings: m };
        }),
      exportFormat: 'pdf',
      setExportFormat: (f) => set({ exportFormat: f }),
      isExporting: false,
      setIsExporting: (v) => set({ isExporting: v }),
      exportProgress: 0,
      setExportProgress: (p) => set({ exportProgress: p }),
      designerSide: 'front',
      setDesignerSide: (s) => set({ designerSide: s }),
      selectedElementId: null,
      setSelectedElementId: (id) => set({ selectedElementId: id }),
      zoom: 0.65,
      setZoom: (z) => set({ zoom: Math.max(0.2, Math.min(2, z)) }),
      showHelp: false,
      setShowHelp: (v) => set({ showHelp: v }),
      toast: null,
      showToast: (message, type = 'info') => set({ toast: { message, type } }),
      clearToast: () => set({ toast: null }),
      darkMode: false,
      setDarkMode: (v) =>
        set(() => {
          const userId = auth.currentUser?.uid;
          if (userId) {
            saveFullStateToFirestore(userId, { darkMode: v });
          }
          return { darkMode: v };
        }),
      themeColor: '#4165b4',
      setThemeColor: (color) =>
        set(() => {
          const userId = auth.currentUser?.uid;
          if (userId) {
            saveFullStateToFirestore(userId, { themeColor: color, themeGradientColor: color });
          }
          return { themeColor: color, themeGradientColor: color };
        }),
      themeGradientColor: '#4165b4',
      setThemeGradientColor: (color) =>
        set(() => {
          const userId = auth.currentUser?.uid;
          if (userId) {
            saveFullStateToFirestore(userId, { themeGradientColor: color });
          }
          return { themeGradientColor: color };
        }),
      cloudSyncStatus: 'idle',
      exportFullProjectBackup: () => {
        const state = get();
        const backupData = {
          app: 'CardGenStudio',
          version: '1.0',
          exportedAt: new Date().toISOString(),
          organization: state.organization,
          hasSetup: state.hasSetup,
          templates: state.templates,
          activeTemplateId: state.activeTemplateId,
          cardDataList: state.cardDataList,
          activeCardIndex: state.activeCardIndex,
          columnMappings: state.columnMappings,
        };
        const jsonStr = JSON.stringify(backupData, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const orgName = (state.organization?.name || 'cardgen').replace(/[^a-z0-9]/gi, '_').toLowerCase();
        const dateStr = new Date().toISOString().split('T')[0];
        a.href = url;
        a.download = `${orgName}_project_backup_${dateStr}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        get().showToast('Full project backup downloaded successfully!', 'success');
      },
      importFullProjectBackup: (jsonData: string) => {
        try {
          if (typeof jsonData !== 'string' || jsonData.length > 10 * 1024 * 1024) {
            get().showToast('Backup file is invalid or exceeds 10MB limit.', 'error');
            return false;
          }
          const parsed = JSON.parse(jsonData);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            get().showToast('Invalid backup file.', 'error');
            return false;
          }
          const data = sanitizeJsonObject(parsed);

          const sanitizeImportedTemplate = (t: any): CardTemplate => {
            const safeCanva = isSafeCanvaEmbedUrl(t.canvaEmbedUrl) ? t.canvaEmbedUrl : undefined;
            const safeCanvaBack = isSafeCanvaEmbedUrl(t.canvaEmbedUrlBack) ? t.canvaEmbedUrlBack : undefined;
            return autoFitTemplate({
              ...t,
              cardWidth: clampCardDimension(t.cardWidth, 638),
              cardHeight: clampCardDimension(t.cardHeight, 1010),
              canvaEmbedUrl: safeCanva,
              canvaEmbedUrlBack: safeCanvaBack,
              name: typeof t.name === 'string' && t.name.trim() ? t.name : 'Imported Template',
              description: typeof t.description === 'string' ? t.description : 'Imported custom template',
              category: t.category || 'custom',
              frontElements: Array.isArray(t.frontElements) ? t.frontElements.map((el: any) => ({ ...el, style: el?.style || {} })) : [],
              backElements: Array.isArray(t.backElements) ? t.backElements.map((el: any) => ({ ...el, style: el?.style || {} })) : [],
            } as CardTemplate);
          };

          // Single Template import fallback
          if (
            typeof data.cardWidth === 'number' && data.cardWidth > 0 &&
            typeof data.cardHeight === 'number' && data.cardHeight > 0 &&
            (Array.isArray(data.frontElements) || Array.isArray(data.backElements))
          ) {
            const template = sanitizeImportedTemplate(data);
            const exists = get().templates.some((t) => t.id === template.id);
            if (exists) {
              get().updateTemplate(template.id, template);
            } else {
              get().addTemplate(template);
            }
            get().setActiveTemplate(template.id);
            get().showToast(`Template "${template.name}" imported & set active!`, 'success');
            return true;
          }

          // Full Project Backup import
          const rawOrg = data.organization && typeof data.organization === 'object' ? data.organization : {};
          const newOrg: Organization = { ...defaultOrg, ...rawOrg };
          const newTemplates: CardTemplate[] = Array.isArray(data.templates)
            ? data.templates
                .filter((t: any) => t && typeof t === 'object' && Number(t.cardWidth) > 0 && Number(t.cardHeight) > 0)
                .map((t: any) => sanitizeImportedTemplate(t))
            : [];
          const newCards = Array.isArray(data.cardDataList)
            ? data.cardDataList.filter((c: any) => c && typeof c === 'object')
            : [];
          const finalTemplates = newTemplates.length > 0 ? newTemplates : get().templates;
          const rawActiveTId = typeof data.activeTemplateId === 'string' ? data.activeTemplateId : null;
          const activeTId = rawActiveTId && finalTemplates.some((t: CardTemplate) => t.id === rawActiveTId)
            ? rawActiveTId
            : (finalTemplates[0]?.id || get().activeTemplateId);
          const finalCards = ensureCardIds(newCards.length > 0 ? newCards : [defaultCardData]);
          const activeCIdx = typeof data.activeCardIndex === 'number'
            ? Math.max(0, Math.min(data.activeCardIndex, finalCards.length - 1))
            : 0;
          const colMappings = Array.isArray(data.columnMappings) ? data.columnMappings : [];
          const setup = typeof data.hasSetup === 'boolean' ? data.hasSetup : Boolean(newOrg.name);

          set({
            organization: newOrg,
            templates: finalTemplates,
            cardDataList: finalCards,
            activeTemplateId: activeTId,
            activeCardIndex: activeCIdx,
            columnMappings: colMappings,
            hasSetup: setup,
          });

          const userId = auth.currentUser?.uid;
          if (userId) {
            newTemplates.forEach((t: CardTemplate) => {
              if (!t.isBuiltIn) {
                saveTemplateToFirestore(userId, t);
              }
            });
            saveFullStateToFirestore(userId, {
              organization: newOrg,
              cardDataList: finalCards,
              activeTemplateId: activeTId,
              columnMappings: colMappings,
              hasSetup: setup,
            });
          }

          get().showToast('Full project backup restored in 1 click! All templates, settings, and cards loaded.', 'success');
          return true;
        } catch (e) {
          console.error('Error importing project backup:', e);
          get().showToast('Failed to import backup. File must be valid JSON.', 'error');
          return false;
        }
      },
    }),
    {
      name: 'idcard-studio-storage-guest',
      storage: createJSONStorage(() => idbStorage),
      onRehydrateStorage: () => (state, error) => {
        if (!error && state) {
          const autoFitted = state.templates.map((t) => autoFitTemplate(t));
          // Deduplicate templates by ID
          const uniqueTemplates = autoFitted.filter(
            (t, index, self) => self.findIndex((x) => x.id === t.id) === index
          );
          useAppStore.setState({ templates: uniqueTemplates });

          if (uniqueTemplates.length === 0) {
            import('@/templates/built-in').then(({ getBuiltInTemplates }) => {
              const builtIns = getBuiltInTemplates();
              const currentT = useAppStore.getState().templates;
              const missing = builtIns.filter((t) => !currentT.some((x) => x.id === t.id));
              if (missing.length > 0) {
                useAppStore.setState({ templates: [...currentT, ...missing] });
              }
              sessionIsDirty = false;
            });
          } else {
            sessionIsDirty = false;
          }
        }
      },
      partialize: (state) => ({
        organization: state.organization,
        hasSetup: state.hasSetup,
        templates: state.templates,
        activeTemplateId: state.activeTemplateId,
        cardDataList: state.cardDataList,
        activeCardIndex: state.activeCardIndex,
        columnMappings: state.columnMappings,
        exportFormat: state.exportFormat,
        designerSide: state.designerSide,
        zoom: state.zoom,
        darkMode: state.darkMode,
        themeColor: state.themeColor,
        themeGradientColor: state.themeGradientColor,
      }),
    }
  )
);

export function getFieldValue(
  card: CardData | undefined,
  field: DataField | undefined,
  org: Organization
): string {
  if (!field) return '';
  if (field === 'orgName') return org.name || '';
  if (field === 'orgAddress') return org.address || '';
  if (field === 'orgPhone') return org.phone || '';
  if (field === 'orgEmail') return org.email || '';
  if (field === 'orgWebsite') return org.website || '';
  if (field === 'orgTagline') return org.tagline || '';
  if (field === 'orgEmergency') return org.emergencyContact || '';
  if (!card) return '';
  return card[field] || '';
}

export async function syncStoreWithFirestore(userId: string | null) {
  if (!userId || auth.currentUser?.uid !== userId) return;

  useAppStore.setState({ cloudSyncStatus: 'syncing' });
  try {
    // 1. Fetch remote user profile document
    const userDocRef = doc(db, 'users', userId);
    const userDocSnap = await getDoc(userDocRef);
    if (auth.currentUser?.uid !== userId) return;
    let remoteData: any = null;

    if (userDocSnap.exists()) {
      remoteData = userDocSnap.data();
    }

    // 2. Fetch remote custom templates
    const templatesColRef = collection(db, 'users', userId, 'templates');
    const templatesSnap = await getDocs(templatesColRef);
    if (auth.currentUser?.uid !== userId) return;
    const remoteTemplates: CardTemplate[] = [];
    templatesSnap.forEach((docSnap) => {
      remoteTemplates.push(docSnap.data() as CardTemplate);
    });

    const { getBuiltInTemplates } = await import('@/templates/built-in');
    if (auth.currentUser?.uid !== userId) return;
    const builtIns = getBuiltInTemplates();

    const mergedTemplatesMap = new Map<string, CardTemplate>();
    builtIns.forEach((t) => mergedTemplatesMap.set(t.id, autoFitTemplate(t)));
    remoteTemplates.forEach((t) => mergedTemplatesMap.set(t.id, autoFitTemplate(t)));

    const mergedTemplates = Array.from(mergedTemplatesMap.values());

    if (remoteData) {
      // User has existing cloud data: Load ONLY this specific user's cloud data
      const mergedOrg: Organization = { ...defaultOrg, ...(remoteData.organization || {}) };
      const localState = useAppStore.getState();

      let mergedCards: CardData[];
      if (Array.isArray(remoteData.cardDataList) && remoteData.cardDataList.length > 0) {
        mergedCards = ensureCardIds(remoteData.cardDataList);
        lastSyncedCards = mergedCards;
        cardSubcollectionActive = false;
      } else {
        // Phase 2: Check `users/{uid}/cards` subcollection when parent doc omits cardDataList
        const subRes = await loadCardsFromFirestore(userId);
        if (auth.currentUser?.uid !== userId) return;
        mergedCards = mergeRemoteAndLocalCards(subRes.cards, localState.cardDataList, defaultCardData);
        if (subRes.cards.length > 0) {
          lastSyncedCards = subRes.cards;
          cardSubcollectionActive = true;
        } else {
          lastSyncedCards = [];
          cardSubcollectionActive = isCloudSubcollectionEnabled();
        }
      }

      const clampedCardIdx = Math.max(0, Math.min(localState.activeCardIndex, mergedCards.length - 1));
      const remoteActiveId = typeof remoteData.activeTemplateId === 'string' ? remoteData.activeTemplateId : null;
      const mergedActiveTemplateId = remoteActiveId && mergedTemplates.some((t) => t.id === remoteActiveId)
        ? remoteActiveId
        : (mergedTemplates[0]?.id || null);
      const mergedHasSetup = typeof remoteData.hasSetup === 'boolean' ? remoteData.hasSetup : Boolean(mergedOrg.name);
      const mergedColumnMappings = Array.isArray(remoteData.columnMappings) ? remoteData.columnMappings : [];
      const mergedThemeColor = remoteData.themeColor || '#4165b4';
      const mergedThemeGrad = remoteData.themeGradientColor || '#4165b4';
      const mergedDarkMode = typeof remoteData.darkMode === 'boolean' ? remoteData.darkMode : false;

      useAppStore.setState({
        organization: mergedOrg,
        cardDataList: mergedCards,
        activeCardIndex: clampedCardIdx,
        templates: mergedTemplates,
        activeTemplateId: mergedActiveTemplateId,
        hasSetup: mergedHasSetup,
        columnMappings: mergedColumnMappings,
        themeColor: mergedThemeColor,
        themeGradientColor: mergedThemeGrad,
        darkMode: mergedDarkMode,
        cloudSyncStatus: 'synced',
      });
    } else {
      // First time login on this account: Check if local IndexedDB for this user has custom data
      const localState = useAppStore.getState();
      const isLocalCardsCustom =
        Array.isArray(localState.cardDataList) &&
        localState.cardDataList.length > 0 &&
        localState.cardDataList[0]?.code !== 'DEMO-001';

      if (!isLocalCardsCustom && !localState.organization.name) {
        // Clean initial state for new user
        useAppStore.setState({
          organization: defaultOrg,
          hasSetup: false,
          templates: mergedTemplates,
          activeTemplateId: mergedTemplates[0]?.id || null,
          cardDataList: ensureCardIds([defaultCardData]),
          activeCardIndex: 0,
          columnMappings: [],
        });
      } else {
        useAppStore.setState({
          templates: mergedTemplates,
          cardDataList: ensureCardIds(localState.cardDataList),
        });
      }

      lastSyncedCards = [];
      await saveFullStateToFirestore(userId);
      if (auth.currentUser?.uid !== userId) return;
      for (const t of mergedTemplates) {
        if (!t.isBuiltIn) {
          await saveTemplateToFirestore(userId, t);
          if (auth.currentUser?.uid !== userId) return;
        }
      }
    }

    // Ensure active template is valid
    if (auth.currentUser?.uid !== userId) return;
    const currentActiveId = useAppStore.getState().activeTemplateId;
    if (!currentActiveId && mergedTemplates.length > 0) {
      useAppStore.setState({ activeTemplateId: mergedTemplates[0].id });
    }
    sessionIsDirty = false;
  } catch (e) {
    if (auth.currentUser?.uid !== userId) return;
    if (isCloudUnavailableError(e)) {
      useAppStore.setState({ cloudSyncStatus: 'local-only' });
      return;
    }
    console.error('Error syncing store with Firestore:', e);
    useAppStore.setState({ cloudSyncStatus: 'error' });
  }
}

const resetStoreToDefaults = () => {
  sessionIsDirty = false;
  latestSyncGen++;
  lastSyncedCards = [];
  cardSubcollectionActive = false;
  useAppStore.setState({
    organization: defaultOrg,
    hasSetup: false,
    templates: [],
    activeTemplateId: null,
    cardDataList: [defaultCardData],
    activeCardIndex: 0,
    columnMappings: [],
    selectedElementId: null,
    activeTab: 'dashboard',
    cloudSyncStatus: 'idle',
  });
};

export async function exportAutoProjectBackup(userId: string, email?: string) {
  try {
    const state = useAppStore.getState();
    const backupData = {
      app: 'CardGenStudio',
      version: '1.0',
      exportedAt: new Date().toISOString(),
      userEmail: email || auth.currentUser?.email || '',
      userId: userId,
      organization: state.organization,
      hasSetup: state.hasSetup,
      templates: state.templates,
      activeTemplateId: state.activeTemplateId,
      cardDataList: state.cardDataList,
      activeCardIndex: state.activeCardIndex,
      columnMappings: state.columnMappings,
      darkMode: state.darkMode,
      themeColor: state.themeColor,
      themeGradientColor: state.themeGradientColor,
    };

    const jsonStr = JSON.stringify(backupData, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const orgOrEmail = (state.organization?.name || email || 'cardgen').replace(/[^a-z0-9]/gi, '_').toLowerCase();
    const dateStr = new Date().toISOString().split('T')[0];
    a.href = url;
    a.download = `CardGen_ProjectBackup_${orgOrEmail}_${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (e) {
    console.error('Error generating automatic backup on logout:', e);
  }
}

const withTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T | undefined> =>
  new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        console.warn(`${label} timed out after ${ms}ms; continuing.`);
        resolve(undefined);
      }
    }, ms);
    promise
      .then((val) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val);
        }
      })
      .catch((err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          console.warn(`${label} failed:`, err);
          resolve(undefined);
        }
      });
  });

export async function switchStoreUser(userId: string | null) {
  // Always cancel any pending debounced write before resetting or switching users
  debouncedSaveFullStateToFirestore.cancel();

  // If signing out from a previous user, attempt a brief best-effort cloud save
  // without ever allowing offline/slow Firestore to block sign-out.
  const currentUserId = auth.currentUser?.uid;
  const currentEmail = auth.currentUser?.email || undefined;

  if (currentUserId && !userId) {
    await withTimeout(
      saveFullStateToFirestore(currentUserId),
      1500,
      'Logout cloud sync'
    );
    if (sessionIsDirty) {
      exportAutoProjectBackup(currentUserId, currentEmail).catch(() => {});
      sessionIsDirty = false;
    }
  }

  // Reset memory state to defaults first to guarantee zero data leakage between accounts
  resetStoreToDefaults();

  if (userId) {
    // Switch to isolated user storage key in IndexedDB
    const name = `idcard-studio-storage-${userId}`;
    useAppStore.persist.setOptions({ name });
    await withTimeout(
      Promise.resolve(useAppStore.persist.rehydrate()),
      2500,
      'Store rehydrate'
    );

    // Sync with Firestore cloud storage in the background so the UI renders immediately
    // from local IndexedDB instead of blocking on a blank screen when network/Firestore is slow.
    syncStoreWithFirestore(userId)
      .catch((err) => console.warn('Background Firestore sync failed:', err));
    sessionIsDirty = false;
  } else {
    // Switch to guest storage key (never block sign-out on stalled IndexedDB locks)
    const name = 'idcard-studio-storage-guest';
    useAppStore.persist.setOptions({ name });
    await withTimeout(
      Promise.resolve(useAppStore.persist.rehydrate()),
      2000,
      'Guest store rehydrate'
    );
    sessionIsDirty = false;
  }
}
