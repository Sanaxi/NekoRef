import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import type { AppSettings } from '../types/board'
import type { CharacterCardItem, CostumeItem, PortraitItem, PoseItem, ServerStatus } from '../types/gallery'
import { idbDeleteOfflineMeta, idbGetAllOfflineMeta, idbSaveOfflineMeta } from './idb'

export type OfflinePackId =
  | 'character'
  | 'pose-white'
  | 'pose-depth'
  | 'costume-real'
  | 'costume-shisei'
  | 'portrait'

export type OfflineQuality = 'thumb' | 'full'

export interface OfflinePackDefinition {
  id: OfflinePackId
  title: string
  subtitle: string
  jsonPath: string
  countLabel: string
  thumbSizeLabel: string
  fullSizeLabel: string
}

export interface OfflinePackState {
  id: OfflinePackId
  downloadedFiles: number
  totalEstimatedFiles: number
  quality: OfflineQuality | null
  bytes: number
  updatedAt: number
  hasJson: boolean
}

export interface DownloadProgress {
  packId: OfflinePackId
  done: number
  total: number
  bytes: number
  status: 'downloading' | 'done' | 'paused' | 'error'
  error?: string
}

export const OFFLINE_PACKS: OfflinePackDefinition[] = [
  {
    id: 'character',
    title: '原创角色卡',
    subtitle: '正/侧/背三视图 + 隐形人台服装拆解与色卡',
    jsonPath: 'data/character-zh.json',
    countLabel: '1,000 张',
    thumbSizeLabel: '约 35 MB',
    fullSizeLabel: '约 280 MB',
  },
  {
    id: 'pose-white',
    title: '姿势库 · 素体白模',
    subtitle: '5 视角人体素体动态参考（单人/上半身）',
    jsonPath: 'data/pose-zh.json',
    countLabel: '1,439 张',
    thumbSizeLabel: '约 25 MB',
    fullSizeLabel: '约 240 MB',
  },
  {
    id: 'pose-depth',
    title: '姿势库 · Depth 深度图',
    subtitle: '与素体一一对应的明暗灰阶体块图',
    jsonPath: 'data/pose-zh.json',
    countLabel: '1,439 张',
    thumbSizeLabel: '约 20 MB',
    fullSizeLabel: '约 140 MB',
  },
  {
    id: 'costume-real',
    title: '服装库 · ギア写实',
    subtitle: '四季穿搭、礼服、派对、泳装等多场景服装',
    jsonPath: 'data/costume-zh.json',
    countLabel: '1,407 套',
    thumbSizeLabel: '约 30 MB',
    fullSizeLabel: '约 260 MB',
  },
  {
    id: 'costume-shisei',
    title: '服装库 · 中国历代 Shisei',
    subtitle: '商至清代多视角传统服饰参考',
    jsonPath: 'data/costume-shisei-zh.json',
    countLabel: '227 视角',
    thumbSizeLabel: '约 8 MB',
    fullSizeLabel: '约 95 MB',
  },
  {
    id: 'portrait',
    title: '人像库 · 51 种发型',
    subtitle: '正脸参考与造型氛围（CC0 1.0）',
    jsonPath: 'data/portrait-zh.json',
    countLabel: '1,499 张',
    thumbSizeLabel: '约 30 MB',
    fullSizeLabel: '约 260 MB',
  },
]

const ROOT_DIR = 'nekoref-offline'
const WEB_CACHE_NAME = 'nekoref-offline-pack-v1'
const ONLINE_ORIGIN = 'https://ai-pose-gallery.anhao.app'

const offlineUrlMap = new Map<string, string>()
const offlineFileSet = new Set<string>()
const packStateMap = new Map<OfflinePackId, OfflinePackState>()
const listeners = new Set<() => void>()

let hydrated = false

function emitChange() {
  for (const fn of listeners) fn()
}

export function subscribeOfflineState(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function isNative(): boolean {
  return Capacitor.isNativePlatform()
}

function cleanRel(p: string): string {
  return (p || '').trim().replace(/\\/g, '/').replace(/^\/+/, '')
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize)
    binary += String.fromCharCode(...sub)
  }
  return btoa(binary)
}

function toDepthThumb(raw: string): string {
  const clean = cleanRel(raw)
  if (clean.startsWith('thumbs/depth/')) return clean
  if (clean.startsWith('thumbs/')) {
    return `thumbs/depth/${clean.slice('thumbs/'.length).replace(/\.(jpe?g|png)$/i, '.webp')}`
  }
  return clean
}

function toDepthFull(raw: string): string {
  const clean = cleanRel(raw)
  if (clean.startsWith('img/depth/')) return clean
  if (clean.startsWith('img/')) {
    return `img/depth/${clean.slice('img/'.length).replace(/\.(png|jpe?g)$/i, '.webp')}`
  }
  return clean
}

function resolveDownloadBaseUrl(settings: AppSettings, status: ServerStatus): {
  baseUrl: string
  label: string
} {
  if (settings.sourceMode === 'lan' && settings.lanUrl.trim()) {
    return {
      baseUrl: `${settings.lanUrl.trim().replace(/\/+$/, '')}/gallery-assets`,
      label: '局域网电脑',
    }
  }
  if (status.ok && status.hasLocalLibrary && !isNative()) {
    return { baseUrl: '/gallery-assets', label: '本地电脑' }
  }
  if (status.ok && status.hasOnlineProxy && !isNative()) {
    return { baseUrl: '/online-proxy', label: '在线代理' }
  }
  return { baseUrl: ONLINE_ORIGIN, label: '在线图库' }
}

export function getDownloadSourceLabel(settings: AppSettings, status: ServerStatus): string {
  return resolveDownloadBaseUrl(settings, status).label
}

export async function hydrateOfflineCache(): Promise<void> {
  if (hydrated) return
  hydrated = true
  try {
    const records = await idbGetAllOfflineMeta()
    offlineFileSet.clear()
    offlineUrlMap.clear()
    packStateMap.clear()

    let nativeBaseUri = ''
    if (isNative()) {
      try {
        const uriRes = await Filesystem.getUri({ directory: Directory.Data, path: ROOT_DIR })
        nativeBaseUri = Capacitor.convertFileSrc(uriRes.uri).replace(/\/+$/, '')
      } catch {
        // Directory may not exist yet before first download
      }
    }

    for (const rec of records) {
      const packId = rec.packId as OfflinePackId
      const hasJson = rec.files.some((f) => f.endsWith('.json'))
      for (const rel of rec.files) {
        const c = cleanRel(rel)
        offlineFileSet.add(c)
        if (isNative() && nativeBaseUri && !c.endsWith('.json')) {
          offlineUrlMap.set(c, `${nativeBaseUri}/${c}`)
        }
      }
      packStateMap.set(packId, {
        id: packId,
        downloadedFiles: rec.files.filter((f) => !f.endsWith('.json')).length,
        totalEstimatedFiles: rec.files.filter((f) => !f.endsWith('.json')).length,
        quality: rec.quality,
        bytes: rec.bytes || 0,
        updatedAt: rec.updatedAt || 0,
        hasJson,
      })
    }
    emitChange()
  } catch {
    // ignore hydrate error
  }
}

export function getOfflinePackStates(): OfflinePackState[] {
  return OFFLINE_PACKS.map((def) => {
    const existing = packStateMap.get(def.id)
    if (existing) return existing
    return {
      id: def.id,
      downloadedFiles: 0,
      totalEstimatedFiles: 0,
      quality: null,
      bytes: 0,
      updatedAt: 0,
      hasJson: false,
    }
  })
}

export function isPackOffline(packId: OfflinePackId): boolean {
  const s = packStateMap.get(packId)
  return Boolean(s && s.hasJson && s.downloadedFiles > 0)
}

export function resolveOfflineAssetUrl(rawPath: string, fallbackThumbPath?: string): string | null {
  if (!isNative()) return null
  if (!rawPath || /^(https?:\/\/|data:|blob:|\/custom-assets\/|\/gallery-assets\/|\/online-proxy\/)/i.test(rawPath)) {
    return null
  }
  const clean = cleanRel(rawPath)
  const direct = offlineUrlMap.get(clean)
  if (direct) return direct
  if (fallbackThumbPath) {
    const thumbClean = cleanRel(fallbackThumbPath)
    const fallback = offlineUrlMap.get(thumbClean)
    if (fallback) return fallback
  }
  return null
}

export async function readOfflineJson<T>(relPath: string): Promise<T | null> {
  const clean = cleanRel(relPath)
  if (!offlineFileSet.has(clean)) return null
  try {
    if (isNative()) {
      const res = await Filesystem.readFile({
        directory: Directory.Data,
        path: `${ROOT_DIR}/${clean}`,
      })
      if (typeof res.data === 'string') {
        try {
          return JSON.parse(res.data) as T
        } catch {
          return JSON.parse(atob(res.data)) as T
        }
      }
      return null
    }
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(WEB_CACHE_NAME)
      const hit = await cache.match(`/__offline/${clean}`)
      if (hit) return (await hit.json()) as T
    }
  } catch {
    return null
  }
  return null
}

export async function resolveOfflineBlobUrlIfWeb(rawPath: string, fallbackThumbPath?: string): Promise<string | null> {
  if (isNative() || typeof caches === 'undefined') return null
  const clean = cleanRel(rawPath)
  if (!offlineFileSet.has(clean) && (!fallbackThumbPath || !offlineFileSet.has(cleanRel(fallbackThumbPath)))) {
    return null
  }
  const target = offlineFileSet.has(clean) ? clean : cleanRel(fallbackThumbPath || '')
  try {
    const cache = await caches.open(WEB_CACHE_NAME)
    const hit = await cache.match(`/__offline/${target}`)
    if (!hit) return null
    const blob = await hit.blob()
    return URL.createObjectURL(blob)
  } catch {
    return null
  }
}

async function saveOfflineFile(relPath: string, buffer: ArrayBuffer, contentType: string): Promise<string | null> {
  const clean = cleanRel(relPath)
  if (isNative()) {
    await Filesystem.writeFile({
      directory: Directory.Data,
      path: `${ROOT_DIR}/${clean}`,
      data: arrayBufferToBase64(buffer),
      recursive: true,
    })
    const uriRes = await Filesystem.getUri({
      directory: Directory.Data,
      path: `${ROOT_DIR}/${clean}`,
    })
    const url = Capacitor.convertFileSrc(uriRes.uri)
    offlineUrlMap.set(clean, url)
    offlineFileSet.add(clean)
    return url
  }
  if (typeof caches !== 'undefined') {
    const cache = await caches.open(WEB_CACHE_NAME)
    await cache.put(
      `/__offline/${clean}`,
      new Response(buffer.slice(0), {
        headers: { 'Content-Type': contentType || 'application/octet-stream' },
      })
    )
    offlineFileSet.add(clean)
  }
  return null
}

function collectPackAssetPaths(packId: OfflinePackId, json: unknown, quality: OfflineQuality): string[] {
  const paths = new Set<string>()
  const add = (p?: string) => {
    if (!p || /^(https?:\/\/|data:|blob:)/i.test(p)) return
    paths.add(cleanRel(p))
  }

  if (packId === 'character' && Array.isArray(json)) {
    for (const c of json as CharacterCardItem[]) {
      add(c.缩略图)
      if (quality === 'full') add(c.原图)
    }
  } else if (packId === 'pose-white' && Array.isArray(json)) {
    for (const p of json as PoseItem[]) {
      add(p.缩略图)
      if (quality === 'full') add(p.原图)
    }
  } else if (packId === 'pose-depth' && Array.isArray(json)) {
    for (const p of json as PoseItem[]) {
      add(toDepthThumb(p.缩略图))
      if (quality === 'full') add(toDepthFull(p.原图 || p.缩略图))
    }
  } else if (packId === 'costume-real' && Array.isArray(json)) {
    for (const c of json as CostumeItem[]) {
      add(c.缩略图)
      if (quality === 'full') add(c.原图 || c.预览图)
    }
  } else if (packId === 'costume-shisei' && Array.isArray(json)) {
    for (const c of json as CostumeItem[]) {
      add(c.缩略图)
      if (quality === 'full') add(c.原图 || c.预览图)
      if (Array.isArray(c.views)) {
        for (const v of c.views) {
          add(v.缩略图)
          if (quality === 'full') add(v.原图 || v.预览图)
        }
      }
    }
  } else if (packId === 'portrait' && Array.isArray(json)) {
    for (const p of json as PortraitItem[]) {
      add(p.缩略图)
      if (quality === 'full') add(p.原图)
    }
  }

  return Array.from(paths)
}

export async function downloadOfflinePack(
  packId: OfflinePackId,
  quality: OfflineQuality,
  settings: AppSettings,
  status: ServerStatus,
  onProgress: (progress: DownloadProgress) => void,
  signal: AbortSignal
): Promise<void> {
  const def = OFFLINE_PACKS.find((p) => p.id === packId)
  if (!def) throw new Error('未知离线包')

  const { baseUrl } = resolveDownloadBaseUrl(settings, status)
  const existingRecords = await idbGetAllOfflineMeta()
  const existing = existingRecords.find((r) => r.packId === packId)
  const savedSet = new Set<string>(existing?.files || [])
  let totalBytes = existing?.bytes || 0

  onProgress({ packId, done: 0, total: 1, bytes: totalBytes, status: 'downloading' })

  // 1. Download JSON index first
  const jsonUrl = `${baseUrl}/${def.jsonPath}`
  const jsonRes = await fetch(jsonUrl, { signal, cache: 'no-store' })
  if (!jsonRes.ok) throw new Error(`下载索引失败 (HTTP ${jsonRes.status})`)
  const jsonBuf = await jsonRes.arrayBuffer()
  const jsonText = new TextDecoder('utf-8').decode(jsonBuf)
  const parsed = JSON.parse(jsonText)
  await saveOfflineFile(def.jsonPath, jsonBuf, 'application/json; charset=utf-8')
  if (!savedSet.has(def.jsonPath)) {
    savedSet.add(def.jsonPath)
    totalBytes += jsonBuf.byteLength
  }

  // 2. Collect all asset paths
  const targets = collectPackAssetPaths(packId, parsed, quality)
  const total = targets.length
  let done = 0

  const persistMeta = async () => {
    const filesArr = Array.from(savedSet)
    await idbSaveOfflineMeta({
      packId,
      quality,
      files: filesArr,
      updatedAt: Date.now(),
      bytes: totalBytes,
    })
    packStateMap.set(packId, {
      id: packId,
      downloadedFiles: filesArr.filter((f) => !f.endsWith('.json')).length,
      totalEstimatedFiles: total,
      quality,
      bytes: totalBytes,
      updatedAt: Date.now(),
      hasJson: true,
    })
    emitChange()
  }

  await persistMeta()

  // Filter out files already downloaded
  const queue = targets.filter((rel) => {
    if (savedSet.has(rel) && offlineFileSet.has(rel)) {
      done += 1
      return false
    }
    return true
  })

  onProgress({ packId, done, total, bytes: totalBytes, status: 'downloading' })

  const concurrency = 6
  let cursor = 0
  let sinceSave = 0
  let lastError = ''

  const worker = async () => {
    while (cursor < queue.length) {
      if (signal.aborted) return
      const idx = cursor++
      const rel = queue[idx]
      try {
        const res = await fetch(`${baseUrl}/${rel}`, { signal })
        if (!res.ok) {
          lastError = `HTTP ${res.status}`
          done += 1
          continue
        }
        const buf = await res.arrayBuffer()
        const ct = res.headers.get('content-type') || (rel.endsWith('.webp') ? 'image/webp' : 'image/jpeg')
        await saveOfflineFile(rel, buf, ct)
        savedSet.add(rel)
        totalBytes += buf.byteLength
      } catch (err) {
        if (signal.aborted) return
        lastError = err instanceof Error ? err.message : '网络错误'
      }
      done += 1
      sinceSave += 1
      if (sinceSave >= 20 || done === total) {
        sinceSave = 0
        await persistMeta()
        onProgress({ packId, done, total, bytes: totalBytes, status: 'downloading' })
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()))
  await persistMeta()

  if (signal.aborted) {
    onProgress({ packId, done, total, bytes: totalBytes, status: 'paused' })
    return
  }

  if (savedSet.size <= 1 && lastError) {
    onProgress({ packId, done, total, bytes: totalBytes, status: 'error', error: lastError })
    throw new Error(lastError)
  }

  onProgress({ packId, done: total, total, bytes: totalBytes, status: 'done' })
}

export async function deleteOfflinePack(packId: OfflinePackId): Promise<void> {
  const def = OFFLINE_PACKS.find((p) => p.id === packId)
  if (!def) return
  const records = await idbGetAllOfflineMeta()
  const target = records.find((r) => r.packId === packId)
  const otherFiles = new Set<string>()
  for (const r of records) {
    if (r.packId !== packId) {
      for (const f of r.files) otherFiles.add(cleanRel(f))
    }
  }

  if (target) {
    let cache: Cache | null = null
    if (!isNative() && typeof caches !== 'undefined') {
      cache = await caches.open(WEB_CACHE_NAME)
    }
    for (const rel of target.files) {
      const c = cleanRel(rel)
      if (otherFiles.has(c)) continue
      offlineFileSet.delete(c)
      offlineUrlMap.delete(c)
      if (isNative()) {
        try {
          await Filesystem.deleteFile({ directory: Directory.Data, path: `${ROOT_DIR}/${c}` })
        } catch {
          // ignore missing file
        }
      } else if (cache) {
        await cache.delete(`/__offline/${c}`)
      }
    }
  }

  await idbDeleteOfflineMeta(packId)
  packStateMap.delete(packId)
  emitChange()
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
