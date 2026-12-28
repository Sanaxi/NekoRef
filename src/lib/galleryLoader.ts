import type { AppSettings } from '../types/board'
import type { CharacterCardItem, CostumeItem, PortraitItem, PoseGroup, PoseItem, ServerStatus } from '../types/gallery'
import { getEffectiveGalleryBase, ONLINE_GALLERY_BASE } from './assetResolver'
import { readOfflineJson } from './mobileOfflineStore'

const jsonCache = new Map<string, unknown>()

const NSFW_POSE_SYSTEMS = new Set(['全身单人・性感系', '双人缠绵'])
const NSFW_COSTUME_CATEGORIES = new Set(['内衣・睡衣', '性感穿搭'])

export const POSE_ANGLE_ORDER = ['正面', '斜前', '侧面', '背面', '俯视']

async function fetchJsonWithFallback<T>(relPath: string, settings: AppSettings, status: ServerStatus): Promise<T> {
  const { baseUrl, activeSource } = getEffectiveGalleryBase(settings, status)
  const key = `${activeSource}:${baseUrl}:${relPath}`
  if (jsonCache.has(key)) {
    return jsonCache.get(key) as T
  }

  // Prefer offline pack JSON when present locally (unless user explicitly forces LAN sync)
  if (activeSource !== 'lan') {
    const offlineData = await readOfflineJson<T>(relPath)
    if (offlineData !== null) {
      jsonCache.set(key, offlineData)
      return offlineData
    }
  }

  const urls = [`${baseUrl}/${relPath}`]
  if (activeSource !== 'online') {
    const fallbackOnline = status.ok && status.hasOnlineProxy ? '/online-proxy' : ONLINE_GALLERY_BASE
    urls.push(`${fallbackOnline}/${relPath}`)
  }

  let lastErr: unknown = null
  for (const url of urls) {
    try {
      const res = await fetch(url, { cache: 'default' })
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
      const data = (await res.json()) as T
      jsonCache.set(key, data)
      return data
    } catch (err) {
      lastErr = err
    }
  }

  // Last-resort offline fallback if network completely failed even in LAN mode
  const fallbackOffline = await readOfflineJson<T>(relPath)
  if (fallbackOffline !== null) {
    jsonCache.set(key, fallbackOffline)
    return fallbackOffline
  }

  throw lastErr || new Error(`无法加载 ${relPath}`)
}

export function clearGalleryCache() {
  jsonCache.clear()
}

export async function loadCharacters(settings: AppSettings, status: ServerStatus): Promise<CharacterCardItem[]> {
  return fetchJsonWithFallback<CharacterCardItem[]>('data/character-zh.json', settings, status)
}

export async function loadPoses(settings: AppSettings, status: ServerStatus): Promise<PoseItem[]> {
  return fetchJsonWithFallback<PoseItem[]>('data/pose-zh.json', settings, status)
}

export async function loadCostumes(settings: AppSettings, status: ServerStatus): Promise<CostumeItem[]> {
  const primary = await fetchJsonWithFallback<CostumeItem[]>('data/costume-zh.json', settings, status)
  const extras = await Promise.allSettled([
    fetchJsonWithFallback<CostumeItem[]>('data/costume-shisei-zh.json', settings, status),
    fetchJsonWithFallback<CostumeItem[]>('data/costume-gia-anime-zh.json', settings, status),
    fetchJsonWithFallback<CostumeItem[]>('data/costume-anime-zh.json', settings, status),
  ])

  const combined: CostumeItem[] = primary.map((item) => ({
    ...item,
    一级分类: item.一级分类 || '现实',
    来源: item.来源 || 'ギア写实',
  }))

  for (const result of extras) {
    if (result.status === 'fulfilled' && Array.isArray(result.value)) {
      for (const item of result.value) {
        if (!item.source) {
          if (item.id.startsWith('shisei-')) item.source = 'shisei'
          else if (item.id.startsWith('gia-anime-')) item.source = 'gia-anime'
          else if (item.id.startsWith('charadb-')) item.source = 'charadb'
        }
        if (!item.一级分类) {
          item.一级分类 = item.source === 'gia-anime' || item.source === 'charadb' ? '二次元' : '现实'
        }
        combined.push(item)
      }
    }
  }

  return combined
}

export async function loadPortraits(settings: AppSettings, status: ServerStatus): Promise<PortraitItem[]> {
  return fetchJsonWithFallback<PortraitItem[]>('data/portrait-zh.json', settings, status)
}

export function isPoseSfw(item: PoseItem): boolean {
  return !NSFW_POSE_SYSTEMS.has(item.体系)
}

export function isCostumeSfw(item: CostumeItem): boolean {
  if (item.敏感) return false
  return !NSFW_COSTUME_CATEGORIES.has(item.分类)
}

export function groupPoses(items: PoseItem[]): PoseGroup[] {
  const map = new Map<string, PoseGroup>()
  for (const item of items) {
    const key = `${item.体系}__${item.姿势编号 || item.id}`
    let g = map.get(key)
    if (!g) {
      g = {
        key,
        system: item.体系,
        number: item.姿势编号 || '',
        name: item.姿势名称 || '',
        category: item.分类 || '',
        items: [],
        angles: {},
      }
      map.set(key, g)
    }
    g.items.push(item)
    if (item.角度) {
      g.angles[item.角度] = item
    }
  }
  const groups = Array.from(map.values())
  for (const g of groups) {
    g.items.sort((a, b) => {
      const ia = POSE_ANGLE_ORDER.indexOf(a.角度)
      const ib = POSE_ANGLE_ORDER.indexOf(b.角度)
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
    })
  }
  return groups
}

export function selectCostumeView(item: CostumeItem, viewId?: string): CostumeItem {
  const views = item.views
  if (!views || views.length === 0) return item
  const target =
    views.find((v) => v.id === (viewId || item.selectedView || 'front')) ||
    views.find((v) => v.id === 'front') ||
    views[0]
  return {
    ...item,
    selectedView: target.id,
    缩略图: target.缩略图,
    预览图: target.预览图,
    原图: target.原图,
  }
}

export function costumeSourceLabel(item: CostumeItem): string {
  if (item.source === 'shisei' || item.id.startsWith('shisei-')) return 'Shisei历代'
  if (item.source === 'gia-anime' || item.id.startsWith('gia-anime-')) return 'ギア动漫'
  if (item.source === 'charadb' || item.id.startsWith('charadb-')) return 'CharaDB'
  return 'ギア写实'
}
