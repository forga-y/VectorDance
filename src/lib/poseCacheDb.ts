import type { ExtractedVideoResult } from './poseExtractor';

const DB_NAME = 'vectordance_pose_cache';
const DB_VERSION = 1;
const STORE_NAME = 'clips';

export interface StoredPoseCacheEntry extends ExtractedVideoResult {
  key: string;
  videoUrl?: string | null;
  updatedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openCacheDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error ?? new Error('Failed to open pose cache DB'));
      };
    });
  }
  return dbPromise;
}

export async function getLocalPoseCache(key: string): Promise<StoredPoseCacheEntry | null> {
  try {
    const db = await openCacheDb();
    return await new Promise<StoredPoseCacheEntry | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const val = req.result as StoredPoseCacheEntry | undefined;
        resolve(val && Array.isArray(val.rawFrames) && val.rawFrames.length > 0 ? val : null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function saveLocalPoseCache(
  key: string,
  entry: ExtractedVideoResult,
  videoUrl?: string | null
): Promise<void> {
  try {
    const db = await openCacheDb();
    const record: StoredPoseCacheEntry = {
      ...entry,
      key,
      videoUrl: videoUrl ?? null,
      updatedAt: Date.now(),
    };
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Non-fatal: falls back to in-memory & backend cache
  }
}

export async function listLocalPoseCacheKeys(): Promise<string[]> {
  try {
    const db = await openCacheDb();
    return await new Promise<string[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        resolve(Array.isArray(req.result) ? req.result.map(String) : []);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}
