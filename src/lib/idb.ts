import type { AppSettings, BoardDocument } from '../types/board'
import type { FavoriteRecord, UploadedLocalImage } from '../types/gallery'

const DB_NAME = 'refboard-studio-db'
const DB_VERSION = 2

let dbPromise: Promise<IDBDatabase> | null = null
const blobUrlCache = new Map<string, string>()

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('boards')) {
        db.createObjectStore('boards', { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains('blobs')) {
        db.createObjectStore('blobs', { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains('favorites')) {
        db.createObjectStore('favorites', { keyPath: 'key' })
      }
      if (!db.objectStoreNames.contains('uploads')) {
        db.createObjectStore('uploads', { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' })
      }
      if (!db.objectStoreNames.contains('offlineMeta')) {
        db.createObjectStore('offlineMeta', { keyPath: 'packId' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

function txPromise<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode)
        const store = tx.objectStore(storeName)
        const req = fn(store)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
  )
}

export async function idbGetAllBoards(): Promise<BoardDocument[]> {
  try {
    const res = await txPromise<BoardDocument[]>('boards', 'readonly', (s) => s.getAll())
    return (res || []).sort((a, b) => b.updatedAt - a.updatedAt)
  } catch {
    return []
  }
}

export async function idbSaveBoard(board: BoardDocument): Promise<void> {
  await txPromise('boards', 'readwrite', (s) => s.put(board))
}

export async function idbDeleteBoard(id: string): Promise<void> {
  await txPromise('boards', 'readwrite', (s) => s.delete(id))
}

export async function idbSaveBlob(blobId: string, blob: Blob): Promise<string> {
  await txPromise('blobs', 'readwrite', (s) => s.put({ id: blobId, blob }))
  const prev = blobUrlCache.get(blobId)
  if (prev) URL.revokeObjectURL(prev)
  const url = URL.createObjectURL(blob)
  blobUrlCache.set(blobId, url)
  return url
}

export async function idbGetBlobUrl(blobId: string): Promise<string | null> {
  const cached = blobUrlCache.get(blobId)
  if (cached) return cached
  try {
    const record = await txPromise<{ id: string; blob: Blob } | undefined>('blobs', 'readonly', (s) => s.get(blobId))
    if (!record?.blob) return null
    const url = URL.createObjectURL(record.blob)
    blobUrlCache.set(blobId, url)
    return url
  } catch {
    return null
  }
}

export async function idbGetBlob(blobId: string): Promise<Blob | null> {
  try {
    const record = await txPromise<{ id: string; blob: Blob } | undefined>('blobs', 'readonly', (s) => s.get(blobId))
    return record?.blob || null
  } catch {
    return null
  }
}

export async function idbDeleteBlob(blobId: string): Promise<void> {
  const cached = blobUrlCache.get(blobId)
  if (cached) {
    URL.revokeObjectURL(cached)
    blobUrlCache.delete(blobId)
  }
  await txPromise('blobs', 'readwrite', (s) => s.delete(blobId))
}

export async function idbGetFavorites(): Promise<FavoriteRecord[]> {
  try {
    const res = await txPromise<FavoriteRecord[]>('favorites', 'readonly', (s) => s.getAll())
    return (res || []).sort((a, b) => b.addedAt - a.addedAt)
  } catch {
    return []
  }
}

export async function idbPutFavorite(fav: FavoriteRecord): Promise<void> {
  await txPromise('favorites', 'readwrite', (s) => s.put(fav))
}

export async function idbDeleteFavorite(key: string): Promise<void> {
  await txPromise('favorites', 'readwrite', (s) => s.delete(key))
}

export async function idbGetUploads(): Promise<UploadedLocalImage[]> {
  try {
    const res = await txPromise<UploadedLocalImage[]>('uploads', 'readonly', (s) => s.getAll())
    return (res || []).sort((a, b) => b.addedAt - a.addedAt)
  } catch {
    return []
  }
}

export async function idbPutUpload(item: UploadedLocalImage): Promise<void> {
  await txPromise('uploads', 'readwrite', (s) => s.put(item))
}

export async function idbDeleteUpload(id: string): Promise<void> {
  await txPromise('uploads', 'readwrite', (s) => s.delete(id))
}

export async function idbGetSettings(): Promise<Partial<AppSettings> | null> {
  try {
    const res = await txPromise<{ key: string; value: Partial<AppSettings> } | undefined>(
      'settings',
      'readonly',
      (s) => s.get('app')
    )
    return res?.value || null
  } catch {
    return null
  }
}

export async function idbSaveSettings(settings: AppSettings): Promise<void> {
  await txPromise('settings', 'readwrite', (s) => s.put({ key: 'app', value: settings }))
}

export interface OfflinePackMetaRecord {
  packId: string
  quality: 'thumb' | 'full'
  files: string[]
  updatedAt: number
  bytes: number
}

export async function idbGetAllOfflineMeta(): Promise<OfflinePackMetaRecord[]> {
  try {
    const res = await txPromise<OfflinePackMetaRecord[]>('offlineMeta', 'readonly', (s) => s.getAll())
    return res || []
  } catch {
    return []
  }
}

export async function idbSaveOfflineMeta(record: OfflinePackMetaRecord): Promise<void> {
  await txPromise('offlineMeta', 'readwrite', (s) => s.put(record))
}

export async function idbDeleteOfflineMeta(packId: string): Promise<void> {
  await txPromise('offlineMeta', 'readwrite', (s) => s.delete(packId))
}
