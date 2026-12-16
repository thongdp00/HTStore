import type { AppItem, CatalogMeta } from '../types/store';
import type { CatalogSnapshot } from './persistenceLogic';

const LOCAL_CATALOG_KEY = 'htstore_catalog_v2';
const LEGACY_CATALOG_KEY = 'htstore_catalog_v1';
const IDB_NAME = 'htstore-apk-cache';
const IDB_VERSION = 1;
const IDB_STORE = 'apks';

export interface CachedApkRecord {
  appId: string;
  apkFilename: string;
  fileName: string;
  sizeBytes: number;
  blob: Blob;
  savedAt: number;
}

export function readLocalCatalog(): CatalogSnapshot | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw =
      window.localStorage.getItem(LOCAL_CATALOG_KEY) ||
      window.localStorage.getItem(LEGACY_CATALOG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CatalogSnapshot>;
    if (!parsed || !Array.isArray(parsed.apps)) return null;
    return {
      hasUserData: Boolean(parsed.hasUserData),
      updatedAt:
        typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
          ? parsed.updatedAt
          : 0,
      revision:
        typeof parsed.revision === 'number' && Number.isFinite(parsed.revision)
          ? parsed.revision
          : 0,
      apps: parsed.apps as AppItem[],
    };
  } catch {
    return null;
  }
}

export function writeLocalCatalog(apps: AppItem[], meta: CatalogMeta): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const payload: CatalogSnapshot = {
      hasUserData: Boolean(meta.hasUserData),
      updatedAt: meta.updatedAt || 0,
      revision: meta.revision || 0,
      apps,
    };
    window.localStorage.setItem(LOCAL_CATALOG_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota or private-browsing errors cleanly
  }
}

function openApkDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof window === 'undefined' || !window.indexedDB) {
        resolve(null);
        return;
      }
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'appId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveApkBlobToCache(
  record: Omit<CachedApkRecord, 'savedAt'>
): Promise<void> {
  const db = await openApkDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put({
        ...record,
        savedAt: Date.now(),
      } satisfies CachedApkRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore storage quota errors for oversized APKs
  } finally {
    db.close();
  }
}

export async function getApkBlobFromCache(
  appId: string
): Promise<CachedApkRecord | null> {
  const db = await openApkDb();
  if (!db) return null;
  try {
    return await new Promise<CachedApkRecord | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(appId);
      req.onsuccess = () => resolve((req.result as CachedApkRecord) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db.close();
  }
}

export async function deleteApkBlobFromCache(appId: string): Promise<void> {
  const db = await openApkDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.delete(appId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  } finally {
    db.close();
  }
}
