import type {
  DocPage,
  MajorInfo,
  ReaderSettings,
  ReadingHistoryItem,
  SyncConfig,
  SyncState,
} from '../types/content';

const KEYS = {
  settings: 'nbu-icicles:reader-settings:v1',
  bookmarks: 'nbu-icicles:bookmarks:v1',
  history: 'nbu-icicles:history:v1',
  syncConfig: 'nbu-icicles:sync-config:v1',
  syncState: 'nbu-icicles:sync-state:v1',
};

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  theme: 'system',
  fontFamily: 'serif',
  fontSize: 17,
  lineHeight: 1.85,
  contentWidth: 'standard',
  focusMode: false,
};

export const DEFAULT_SYNC_CONFIG: SyncConfig = {
  preset: 'jsdelivr',
  resourceMode: 'online',
  owner: 'NBUComputerRepairClub',
  repo: 'nbu-icicles',
  branch: 'main',
  customMirrorPrefix: 'https://ghfast.top/https://raw.githubusercontent.com',
};

export const DEFAULT_SYNC_STATE: SyncState = {
  lastSyncedAt: null,
  syncedCount: 0,
  sourceLabel: '内置离线快照',
};

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

function safeReadArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadReaderSettings(): ReaderSettings {
  return safeReadJson(KEYS.settings, DEFAULT_READER_SETTINGS);
}

export function saveReaderSettings(settings: ReaderSettings): void {
  localStorage.setItem(KEYS.settings, JSON.stringify(settings));
}

export function loadBookmarks(): string[] {
  return safeReadArray<string>(KEYS.bookmarks);
}

export function saveBookmarks(paths: string[]): void {
  localStorage.setItem(KEYS.bookmarks, JSON.stringify(paths));
}

export function loadReadingHistory(): ReadingHistoryItem[] {
  return safeReadArray<ReadingHistoryItem>(KEYS.history);
}

export function saveReadingHistory(items: ReadingHistoryItem[]): void {
  localStorage.setItem(KEYS.history, JSON.stringify(items.slice(0, 40)));
}

export function loadSyncConfig(): SyncConfig {
  return safeReadJson(KEYS.syncConfig, DEFAULT_SYNC_CONFIG);
}

export function saveSyncConfig(config: SyncConfig): void {
  localStorage.setItem(KEYS.syncConfig, JSON.stringify(config));
}

export function loadSyncState(): SyncState {
  return safeReadJson(KEYS.syncState, DEFAULT_SYNC_STATE);
}

export function saveSyncState(state: SyncState): void {
  localStorage.setItem(KEYS.syncState, JSON.stringify(state));
}

// IndexedDB overlay cache for remotely synced documents and majors
const DB_NAME = 'nbu-icicles-cache';
const DB_VERSION = 1;
const STORE_DOCS = 'docs';
const STORE_META = 'meta';

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_DOCS)) {
        db.createObjectStore(STORE_DOCS, { keyPath: 'path' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadSyncedOverlay(): Promise<{
  docs: DocPage[];
  majors: Record<string, MajorInfo> | null;
}> {
  try {
    const db = await openCacheDb();
    const docs = await new Promise<DocPage[]>((resolve, reject) => {
      const tx = db.transaction(STORE_DOCS, 'readonly');
      const req = tx.objectStore(STORE_DOCS).getAll();
      req.onsuccess = () => resolve((req.result as DocPage[]) || []);
      req.onerror = () => reject(req.error);
    });
    const majors = await new Promise<Record<string, MajorInfo> | null>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('majors');
      req.onsuccess = () => resolve(req.result?.value ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return { docs, majors };
  } catch {
    return { docs: [], majors: null };
  }
}

export async function saveSyncedDocs(
  docs: DocPage[],
  majors?: Record<string, MajorInfo> | null
): Promise<void> {
  const db = await openCacheDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_DOCS, STORE_META], 'readwrite');
    const docStore = tx.objectStore(STORE_DOCS);
    for (const doc of docs) {
      docStore.put(doc);
    }
    if (majors) {
      tx.objectStore(STORE_META).put({ key: 'majors', value: majors });
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function clearSyncedOverlay(): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_DOCS, STORE_META], 'readwrite');
      tx.objectStore(STORE_DOCS).clear();
      tx.objectStore(STORE_META).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore if unavailable
  }
  saveSyncState(DEFAULT_SYNC_STATE);
}
