import type { AppSettings } from '../types/board'
import type { CustomFolderInfo, CustomLocalImage, PoseItem, ServerStatus } from '../types/gallery'
import { resolveOfflineAssetUrl } from './mobileOfflineStore'

export const ONLINE_GALLERY_BASE = 'https://ai-pose-gallery.anhao.app'

let cachedStatus: ServerStatus = {
  ok: false,
  mode: 'standalone',
  port: 4789,
  lanIps: [],
  hasLocalLibrary: false,
  hasOnlineProxy: false,
  libraryPath: '',
  customFolders: [],
}

function normalizeBaseUrl(url: string): string {
  return (url || '').trim().replace(/\/+$/, '')
}

async function fetchStatusFromBase(base: string, timeoutMs = 2500): Promise<ServerStatus | null> {
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const res = await fetch(`${base}/api/status`, { signal: controller.signal, cache: 'no-store' })
    clearTimeout(timer)
    if (res.ok) {
      const data = await res.json()
      if (data && data.ok) {
        return {
          ok: true,
          mode: data.mode || 'standalone',
          port: Number(data.port) || 4789,
          lanIps: Array.isArray(data.lanIps) ? data.lanIps : [],
          hasLocalLibrary: Boolean(data.hasLocalLibrary),
          hasOnlineProxy: Boolean(data.hasOnlineProxy),
          libraryPath: String(data.libraryPath || ''),
          customFolders: Array.isArray(data.customFolders) ? data.customFolders : [],
        }
      }
    }
  } catch {
    // ignore timeout/network failure
  }
  return null
}

export async function probeServerStatus(lanUrlOverride?: string): Promise<ServerStatus> {
  const cleanedLan = lanUrlOverride ? normalizeBaseUrl(lanUrlOverride) : ''

  // 1. When explicitly testing a remote LAN URL, probe it directly over HTTP (do NOT short-circuit to local IPC)
  if (cleanedLan) {
    const remote = await fetchStatusFromBase(cleanedLan, 3500)
    if (remote) {
      cachedStatus = remote
      return cachedStatus
    }
    cachedStatus = {
      ok: false,
      mode: 'standalone',
      port: 4789,
      lanIps: [],
      hasLocalLibrary: false,
      hasOnlineProxy: false,
      libraryPath: '',
      customFolders: [],
    }
    return cachedStatus
  }

  // 2. On Electron, query local host IPC directly for accurate info
  if (window.refBridge) {
    try {
      const info = await window.refBridge.getServerInfo()
      cachedStatus = {
        ok: true,
        mode: 'electron',
        port: info.port,
        lanIps: info.lanIps,
        hasLocalLibrary: info.hasLocalLibrary,
        hasOnlineProxy: Boolean(info.hasOnlineProxy ?? true),
        libraryPath: info.libraryPath,
        customFolders: info.customFolders,
      }
      return cachedStatus
    } catch {
      // fall through to same-origin HTTP probe
    }
  }

  // 3. Same-origin /api/status probe (Vite dev / Electron web / PWA served from PC)
  const local = await fetchStatusFromBase('', 2500)
  if (local) {
    cachedStatus = local
    return cachedStatus
  }

  cachedStatus = {
    ok: false,
    mode: 'standalone',
    port: 4789,
    lanIps: [],
    hasLocalLibrary: false,
    hasOnlineProxy: false,
    libraryPath: '',
    customFolders: [],
  }
  return cachedStatus
}

export function getCachedServerStatus(): ServerStatus {
  return cachedStatus
}

export function setCachedCustomFolders(folders: CustomFolderInfo[]) {
  cachedStatus = { ...cachedStatus, customFolders: folders }
}

export function getEffectiveGalleryBase(settings: AppSettings, status: ServerStatus = cachedStatus): {
  baseUrl: string
  activeSource: 'local' | 'lan' | 'online'
} {
  const onlineBase = status.ok && status.hasOnlineProxy ? '/online-proxy' : ONLINE_GALLERY_BASE

  if (settings.sourceMode === 'online') {
    return { baseUrl: onlineBase, activeSource: 'online' }
  }
  if (settings.sourceMode === 'lan') {
    if (settings.lanUrl.trim()) {
      return { baseUrl: `${normalizeBaseUrl(settings.lanUrl)}/gallery-assets`, activeSource: 'lan' }
    }
    if (status.ok && status.hasLocalLibrary) {
      return { baseUrl: '/gallery-assets', activeSource: 'local' }
    }
    return { baseUrl: onlineBase, activeSource: 'online' }
  }
  // auto mode
  if (status.ok && status.hasLocalLibrary) {
    return { baseUrl: '/gallery-assets', activeSource: 'local' }
  }
  return { baseUrl: onlineBase, activeSource: 'online' }
}

export function getApiBase(settings: AppSettings): string {
  if (settings.sourceMode === 'lan' && settings.lanUrl.trim()) {
    return normalizeBaseUrl(settings.lanUrl)
  }
  return ''
}

export function resolveAssetUrl(
  rawPath: string,
  settings: AppSettings,
  status: ServerStatus = cachedStatus,
  fallbackThumbPath?: string
): string {
  if (!rawPath) return ''
  // Never rewrite absolute URLs, data URIs, blob URIs, or already-rooted proxy/local endpoints
  if (/^(https?:\/\/|data:|blob:)/i.test(rawPath)) {
    return rawPath
  }
  if (
    rawPath.startsWith('/custom-assets/') ||
    rawPath.startsWith('/gallery-assets/') ||
    rawPath.startsWith('/online-proxy/')
  ) {
    if (settings.sourceMode === 'lan' && settings.lanUrl.trim() && !rawPath.startsWith('/online-proxy/')) {
      return `${normalizeBaseUrl(settings.lanUrl)}${rawPath}`
    }
    return rawPath
  }
  // Prefer phone's local offline library pack (0ms, works in Airplane Mode)
  const offlineLocal = resolveOfflineAssetUrl(rawPath, fallbackThumbPath)
  if (offlineLocal) {
    return offlineLocal
  }
  const clean = rawPath.replace(/^\/+/, '')
  const { baseUrl } = getEffectiveGalleryBase(settings, status)
  return `${baseUrl}/${clean}`
}

export function poseThumbRelative(pose: Pick<PoseItem, '缩略图'>, useDepth: boolean): string {
  const raw = pose.缩略图 || ''
  if (!useDepth || /^(data:|blob:|https?:\/\/)/i.test(raw)) return raw
  const clean = raw.replace(/^\/+/, '')
  if (clean.startsWith('thumbs/depth/')) return clean
  if (clean.startsWith('thumbs/')) {
    return `thumbs/depth/${clean.slice('thumbs/'.length).replace(/\.(jpe?g|png)$/i, '.webp')}`
  }
  return clean
}

export function poseFullRelative(pose: Pick<PoseItem, '原图' | '缩略图'>, useDepth: boolean): string {
  const raw = pose.原图 || pose.缩略图 || ''
  if (!useDepth || /^(data:|blob:|https?:\/\/)/i.test(raw)) return raw
  const clean = raw.replace(/^\/+/, '')
  if (clean.startsWith('img/depth/')) return clean
  if (clean.startsWith('img/')) {
    return `img/depth/${clean.slice('img/'.length).replace(/\.(png|jpe?g)$/i, '.webp')}`
  }
  return clean
}

export async function fetchCustomFolderFiles(folderIndex: number, settings: AppSettings): Promise<CustomLocalImage[]> {
  const apiBase = getApiBase(settings)
  try {
    const res = await fetch(`${apiBase}/api/custom-folders/${folderIndex}/files`, { cache: 'no-store' })
    if (!res.ok) return []
    const data = await res.json()
    if (!Array.isArray(data.files)) return []
    return data.files.map((f: { name: string; url: string; folderName: string; size?: number }, idx: number) => ({
      id: `folder-${folderIndex}-${idx}-${f.name}`,
      name: f.name,
      folderName: f.folderName || `文件夹 ${folderIndex + 1}`,
      url: apiBase ? `${apiBase}${f.url}` : f.url,
      size: f.size,
    }))
  } catch {
    return []
  }
}
