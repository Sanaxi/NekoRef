import type { BoardDocument } from '../types/board'
import type { FavoriteRecord, UploadedLocalImage } from '../types/gallery'
import { idbGetBlob, idbPutFavorite, idbPutUpload, idbSaveBlob, idbSaveBoard } from './idb'

export interface SyncStatePayload {
  boards: BoardDocument[]
  favorites: FavoriteRecord[]
  uploads: UploadedLocalImage[]
  updatedAt: number
}

export interface SyncTransport {
  getStateAndBlobs: () => Promise<{ state: SyncStatePayload; blobIds: string[] }>
  putState: (state: SyncStatePayload) => Promise<void>
  uploadBlob: (blobId: string, blob: Blob, name: string) => Promise<void>
  downloadBlob: (blobId: string) => Promise<Blob>
}

export interface TwoWaySyncResult {
  boards: BoardDocument[]
  favorites: FavoriteRecord[]
  uploads: UploadedLocalImage[]
  uploadUrls: Record<string, string>
  uploadedCount: number
  downloadedCount: number
  boardCount: number
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type: mimeType || 'image/png' })
}

function stripEphemeralUrls(boards: BoardDocument[]): BoardDocument[] {
  return boards.map((b) => ({
    ...b,
    items: b.items.map((it) => {
      if (it.type === 'image' && it.localBlobId) {
        return { ...it, src: '', thumbSrc: undefined }
      }
      return it
    }),
  }))
}

async function postGDrive(
  gdriveUrl: string,
  payload: Record<string, unknown>,
  useLocalProxy: boolean
): Promise<Record<string, unknown>> {
  const url = gdriveUrl.trim()
  if (!url.startsWith('https://script.google.com/macros/s/')) {
    throw new Error('请输入有效的 Google Apps Script Web App 链接（https://script.google.com/macros/s/.../exec）')
  }

  let res: Response
  if (useLocalProxy) {
    res = await fetch('/api/gdrive-proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, payload }),
    })
  } else {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow',
    })
  }

  const text = await res.text()
  let parsed: Record<string, unknown>
  try {
    parsed = JSON.parse(text) as Record<string, unknown>
  } catch {
    throw new Error(`云盘返回异常（HTTP ${res.status}），请确认部署权限已设为「所有人可访问」`)
  }
  if (!res.ok || parsed.ok === false) {
    throw new Error(String(parsed.error || `请求失败 HTTP ${res.status}`))
  }
  return parsed
}

export async function pingGoogleDrive(
  gdriveUrl: string,
  gdriveToken: string,
  useLocalProxy: boolean
): Promise<{ folderName: string; folderUrl: string; uploadCount: number }> {
  const res = await postGDrive(
    gdriveUrl,
    { action: 'ping', token: gdriveToken.trim() },
    useLocalProxy
  )
  return {
    folderName: String(res.folderName || 'NekoRef'),
    folderUrl: String(res.folderUrl || ''),
    uploadCount: Number(res.uploadCount) || 0,
  }
}

export function createGDriveSyncTransport(
  gdriveUrl: string,
  gdriveToken: string,
  useLocalProxy: boolean
): SyncTransport {
  const token = gdriveToken.trim()
  return {
    async getStateAndBlobs() {
      const res = await postGDrive(gdriveUrl, { action: 'getState', token }, useLocalProxy)
      const st = (res.state || {}) as Partial<SyncStatePayload>
      return {
        state: {
          boards: Array.isArray(st.boards) ? st.boards : [],
          favorites: Array.isArray(st.favorites) ? st.favorites : [],
          uploads: Array.isArray(st.uploads) ? st.uploads : [],
          updatedAt: Number(st.updatedAt) || 0,
        },
        blobIds: Array.isArray(res.blobIds) ? (res.blobIds as string[]) : [],
      }
    },
    async putState(state) {
      await postGDrive(gdriveUrl, { action: 'putState', token, ...state }, useLocalProxy)
    },
    async uploadBlob(blobId, blob, name) {
      const base64 = await blobToBase64(blob)
      await postGDrive(
        gdriveUrl,
        {
          action: 'uploadBlob',
          token,
          blobId,
          name,
          mimeType: blob.type || 'image/png',
          base64,
        },
        useLocalProxy
      )
    },
    async downloadBlob(blobId) {
      const res = await postGDrive(gdriveUrl, { action: 'downloadBlob', token, blobId }, useLocalProxy)
      const b64 = String(res.base64 || '')
      if (!b64) throw new Error(`云端图片 ${blobId} 内容为空`)
      return base64ToBlob(b64, String(res.mimeType || 'image/png'))
    },
  }
}

export function createLanSyncTransport(apiBase: string): SyncTransport {
  const base = apiBase.trim().replace(/\/+$/, '')
  return {
    async getStateAndBlobs() {
      const [sRes, bRes] = await Promise.all([
        fetch(`${base}/api/sync/state`, { cache: 'no-store' }),
        fetch(`${base}/api/sync/blobs`, { cache: 'no-store' }),
      ])
      if (!sRes.ok) throw new Error(`拉取状态失败 HTTP ${sRes.status}`)
      if (!bRes.ok) throw new Error(`拉取素材列表失败 HTTP ${bRes.status}`)
      const s = (await sRes.json()) as Partial<SyncStatePayload>
      const b = (await bRes.json()) as { blobIds?: string[] }
      return {
        state: {
          boards: Array.isArray(s.boards) ? s.boards : [],
          favorites: Array.isArray(s.favorites) ? s.favorites : [],
          uploads: Array.isArray(s.uploads) ? s.uploads : [],
          updatedAt: Number(s.updatedAt) || 0,
        },
        blobIds: Array.isArray(b.blobIds) ? b.blobIds : [],
      }
    },
    async putState(state) {
      const res = await fetch(`${base}/api/sync/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state),
      })
      if (!res.ok) throw new Error(`上传状态失败 HTTP ${res.status}`)
    },
    async uploadBlob(blobId, blob, name) {
      const base64 = await blobToBase64(blob)
      const res = await fetch(`${base}/api/sync/blob/${encodeURIComponent(blobId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base64,
          mimeType: blob.type || 'image/png',
          name,
        }),
      })
      if (!res.ok) throw new Error(`上传素材 ${name} 失败 HTTP ${res.status}`)
    },
    async downloadBlob(blobId) {
      const res = await fetch(`${base}/api/sync/blob/${encodeURIComponent(blobId)}`, { cache: 'no-store' })
      if (!res.ok) throw new Error(`下载素材 ${blobId} 失败 HTTP ${res.status}`)
      return res.blob()
    },
  }
}

export async function runTwoWaySync(
  transport: SyncTransport,
  local: {
    boards: BoardDocument[]
    favorites: FavoriteRecord[]
    uploads: UploadedLocalImage[]
    uploadUrls: Record<string, string>
  },
  onProgress?: (msg: string) => void
): Promise<TwoWaySyncResult> {
  onProgress?.('正在读取远端清单...')
  const { state: remote, blobIds: remoteBlobIdList } = await transport.getStateAndBlobs()
  const remoteBlobSet = new Set(remoteBlobIdList)

  // Merge uploads metadata by blobId
  const uploadMap = new Map<string, UploadedLocalImage>()
  for (const u of [...remote.uploads, ...local.uploads]) {
    if (u?.blobId && !uploadMap.has(u.blobId)) {
      uploadMap.set(u.blobId, u)
    }
  }

  // Collect all blobIds referenced anywhere (local uploads, remote uploads, board items)
  const localBlobMeta = new Map<string, string>()
  for (const u of local.uploads) localBlobMeta.set(u.blobId, u.name)
  for (const b of local.boards) {
    for (const it of b.items) {
      if (it.type === 'image' && it.localBlobId && !localBlobMeta.has(it.localBlobId)) {
        localBlobMeta.set(it.localBlobId, it.label || it.localBlobId)
      }
    }
  }

  // 1. Upload local blobs missing remotely
  const toUpload: string[] = []
  for (const blobId of localBlobMeta.keys()) {
    if (!remoteBlobSet.has(blobId)) toUpload.push(blobId)
  }

  let uploadedCount = 0
  for (let i = 0; i < toUpload.length; i++) {
    const blobId = toUpload[i]
    const name = localBlobMeta.get(blobId) || blobId
    const blob = await idbGetBlob(blobId)
    if (!blob) continue
    onProgress?.(`正在上传素材 ${i + 1} / ${toUpload.length}：${name}`)
    await transport.uploadBlob(blobId, blob, name)
    remoteBlobSet.add(blobId)
    uploadedCount += 1
  }

  // 2. Download remote blobs missing locally
  const remoteNeeded = new Set<string>(remote.uploads.map((u) => u.blobId))
  for (const b of remote.boards) {
    for (const it of b.items) {
      if (it.type === 'image' && it.localBlobId) remoteNeeded.add(it.localBlobId)
    }
  }
  const toDownload: string[] = []
  for (const blobId of remoteNeeded) {
    if (!remoteBlobSet.has(blobId)) continue
    const existing = await idbGetBlob(blobId)
    if (!existing) toDownload.push(blobId)
  }

  const newUrls: Record<string, string> = { ...local.uploadUrls }
  let downloadedCount = 0
  for (let i = 0; i < toDownload.length; i++) {
    const blobId = toDownload[i]
    const meta = uploadMap.get(blobId)
    onProgress?.(`正在下载素材 ${i + 1} / ${toDownload.length}：${meta?.name || blobId}`)
    try {
      const blob = await transport.downloadBlob(blobId)
      const url = await idbSaveBlob(blobId, blob)
      newUrls[blobId] = url
      downloadedCount += 1
    } catch {
      // skip missing individual blob so rest of sync succeeds
    }
  }

  // Ensure every existing local blob in merged uploads has a live objectURL
  for (const u of uploadMap.values()) {
    if (!newUrls[u.blobId]) {
      const b = await idbGetBlob(u.blobId)
      if (b) newUrls[u.blobId] = await idbSaveBlob(u.blobId, b)
    }
  }

  // 3. Merge favorites (union by key, newest addedAt wins)
  const favMap = new Map<string, FavoriteRecord>()
  for (const f of [...remote.favorites, ...local.favorites]) {
    if (!f?.key) continue
    const prev = favMap.get(f.key)
    if (!prev || (f.addedAt || 0) >= (prev.addedAt || 0)) {
      favMap.set(f.key, f)
    }
  }
  const mergedFavorites = Array.from(favMap.values()).sort((a, b) => b.addedAt - a.addedAt)

  // 4. Merge boards (union by id, newest updatedAt wins; preserve localBlobId items)
  const boardMap = new Map<string, BoardDocument>()
  for (const b of [...remote.boards, ...local.boards]) {
    if (!b?.id) continue
    const prev = boardMap.get(b.id)
    if (!prev || (b.updatedAt || 0) >= (prev.updatedAt || 0)) {
      boardMap.set(b.id, JSON.parse(JSON.stringify(b)) as BoardDocument)
    }
  }
  const mergedBoards = Array.from(boardMap.values())
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((b) => ({
      ...b,
      items: b.items.map((it) => {
        if (it.type === 'image' && it.localBlobId && newUrls[it.localBlobId]) {
          return { ...it, src: newUrls[it.localBlobId] }
        }
        return it
      }),
    }))

  const mergedUploads = Array.from(uploadMap.values()).sort((a, b) => b.addedAt - a.addedAt)

  // 5. Save merged state remotely (strip ephemeral blob: URLs) & locally
  onProgress?.('正在保存同步状态...')
  await transport.putState({
    boards: stripEphemeralUrls(mergedBoards),
    favorites: mergedFavorites,
    uploads: mergedUploads,
    updatedAt: Date.now(),
  })

  for (const b of mergedBoards) await idbSaveBoard(b)
  for (const f of mergedFavorites) await idbPutFavorite(f)
  for (const u of mergedUploads) await idbPutUpload(u)

  return {
    boards: mergedBoards,
    favorites: mergedFavorites,
    uploads: mergedUploads,
    uploadUrls: newUrls,
    uploadedCount,
    downloadedCount,
    boardCount: mergedBoards.length,
  }
}
