import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type BoardBgMode,
  type BoardDocument,
  type CanvasItem,
  type CanvasTool,
  type CameraState,
  type DragAssetPayload,
  type ImageBoardItem,
  type NoteBoardItem,
} from '../types/board'
import type { FavoriteRecord, ServerStatus, UploadedLocalImage } from '../types/gallery'
import {
  idbDeleteBoard,
  idbDeleteFavorite,
  idbDeleteUpload,
  idbGetAllBoards,
  idbGetBlobUrl,
  idbGetFavorites,
  idbGetSettings,
  idbGetUploads,
  idbPutFavorite,
  idbPutUpload,
  idbSaveBlob,
  idbSaveBoard,
  idbSaveSettings,
} from '../lib/idb'
import { getApiBase, poseFullRelative, poseThumbRelative, probeServerStatus, resolveAssetUrl } from '../lib/assetResolver'
import { hydrateOfflineCache, subscribeOfflineState } from '../lib/mobileOfflineStore'
import { createGDriveSyncTransport, createLanSyncTransport, runTwoWaySync } from '../lib/syncEngine'
import { getImageNaturalSize } from '../lib/colorTools'
import { computeFitCamera, createEmptyBoard, createId, packItemsGrid } from '../lib/boardHelpers'

interface ToastMessage {
  id: string
  text: string
  kind: 'info' | 'success' | 'error'
}

interface BoardContextValue {
  ready: boolean
  boards: BoardDocument[]
  activeBoard: BoardDocument
  selectedIds: string[]
  activeTool: CanvasTool
  cropItemId: string | null
  settings: AppSettings
  serverStatus: ServerStatus
  favorites: FavoriteRecord[]
  uploads: UploadedLocalImage[]
  uploadUrls: Record<string, string>
  toasts: ToastMessage[]
  canUndo: boolean
  canRedo: boolean
  viewportSize: { width: number; height: number }
  setViewportSize: (w: number, h: number) => void
  notify: (text: string, kind?: ToastMessage['kind']) => void

  // Selection & tools
  setSelectedIds: (ids: string[]) => void
  setActiveTool: (tool: CanvasTool) => void
  setCropItemId: (id: string | null) => void

  // Camera
  setCamera: (cam: CameraState | ((prev: CameraState) => CameraState)) => void
  fitAll: () => void
  resetZoom: () => void

  // Items
  addImageAsset: (payload: DragAssetPayload, worldPos?: { x: number; y: number }) => Promise<void>
  addLocalFiles: (files: FileList | File[], worldPos?: { x: number; y: number }) => Promise<void>
  addNote: (worldPos?: { x: number; y: number }) => void
  updateItems: (updater: (items: CanvasItem[]) => CanvasItem[], recordHistory?: boolean) => void
  commitHistory: () => void
  deleteSelected: () => void
  duplicateSelected: () => void
  togglePoseDepthForItem: (id: string) => void
  bringLayer: (mode: 'front' | 'back' | 'forward' | 'backward') => void
  packGrid: () => void
  alignRow: () => void
  normalizeHeight: () => void

  // Swatches
  addSwatches: (colors: string[]) => void
  removeSwatch: (hex: string) => void
  clearSwatches: () => void

  // Board ops
  setBgMode: (mode: BoardBgMode) => void
  toggleGlobalGrayscale: () => void
  createBoard: (name?: string) => void
  switchBoard: (id: string) => void
  renameBoard: (id: string, name: string) => void
  duplicateBoard: (id: string) => void
  deleteBoard: (id: string) => void
  importBoardJson: (jsonText: string) => void
  exportBoardJson: () => string
  pushBoardsToLan: () => Promise<void>
  pullBoardsFromLan: () => Promise<void>
  syncWithLan: (onProgress?: (msg: string) => void) => Promise<void>
  syncWithGoogleDrive: (urlOverride?: string, tokenOverride?: string, onProgress?: (msg: string) => void) => Promise<void>

  // History
  undo: () => void
  redo: () => void

  // Settings / Favorites / Uploads
  updateSettings: (patch: Partial<AppSettings>) => void
  refreshServerStatus: (lanUrlOverride?: string) => Promise<ServerStatus>
  toggleFavorite: (fav: Omit<FavoriteRecord, 'addedAt'>) => void
  isFavorite: (key: string) => boolean
  deleteUpload: (upload: UploadedLocalImage) => Promise<void>
  getBoardDisplayItemUrl: (item: ImageBoardItem) => string
}

const BoardContext = createContext<BoardContextValue | null>(null)

const MAX_HISTORY = 50

export const BoardProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false)
  const [boards, setBoards] = useState<BoardDocument[]>(() => [createEmptyBoard('默认参考板')])
  const [activeBoardId, setActiveBoardId] = useState<string>('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [activeTool, setActiveTool] = useState<CanvasTool>('select')
  const [cropItemId, setCropItemId] = useState<string | null>(null)
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [serverStatus, setServerStatus] = useState<ServerStatus>({
    ok: false,
    mode: 'standalone',
    port: 4789,
    lanIps: [],
    hasLocalLibrary: false,
    libraryPath: '',
    customFolders: [],
  })
  const [favorites, setFavorites] = useState<FavoriteRecord[]>([])
  const [uploads, setUploads] = useState<UploadedLocalImage[]>([])
  const [uploadUrls, setUploadUrls] = useState<Record<string, string>>({})
  const [toasts, setToasts] = useState<ToastMessage[]>([])
  const [viewportSize, setViewportSizeState] = useState({ width: window.innerWidth, height: window.innerHeight })

  const undoStackRef = useRef<CanvasItem[][]>([])
  const redoStackRef = useRef<CanvasItem[][]>([])
  const [historyTick, setHistoryTick] = useState(0)
  const saveTimerRef = useRef<number | null>(null)

  const activeBoard = useMemo(() => {
    return boards.find((b) => b.id === activeBoardId) || boards[0]
  }, [boards, activeBoardId])

  const activeBoardRef = useRef(activeBoard)
  activeBoardRef.current = activeBoard

  const settingsRef = useRef(settings)
  settingsRef.current = settings

  const serverStatusRef = useRef(serverStatus)
  serverStatusRef.current = serverStatus

  const notify = useCallback((text: string, kind: ToastMessage['kind'] = 'info') => {
    const id = createId('toast')
    setToasts((prev) => [...prev.slice(-3), { id, text, kind }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 2800)
  }, [])

  const setViewportSize = useCallback((width: number, height: number) => {
    setViewportSizeState((prev) => (prev.width === width && prev.height === height ? prev : { width, height }))
  }, [])

  // Initial load from IndexedDB + offline cache + server status probe
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      await hydrateOfflineCache()
      const [savedBoards, savedSettings, savedFavs, savedUploads] = await Promise.all([
        idbGetAllBoards(),
        idbGetSettings(),
        idbGetFavorites(),
        idbGetUploads(),
      ])
      if (cancelled) return

      const mergedSettings: AppSettings = { ...DEFAULT_SETTINGS, ...(savedSettings || {}) }
      setSettings(mergedSettings)

      const status = await probeServerStatus(mergedSettings.lanUrl || undefined)
      if (!cancelled) setServerStatus(status)

      const urls: Record<string, string> = {}
      for (const up of savedUploads) {
        const u = await idbGetBlobUrl(up.blobId)
        if (u) urls[up.blobId] = u
      }
      if (!cancelled) {
        setUploads(savedUploads)
        setUploadUrls(urls)
        setFavorites(savedFavs)
      }

      let initialBoards = savedBoards
      if (initialBoards.length === 0) {
        const starter = createEmptyBoard('默认参考板')
        starter.camera = { x: Math.round(window.innerWidth / 2), y: Math.round(window.innerHeight / 2), zoom: 1 }
        initialBoards = [starter]
        await idbSaveBoard(starter)
      } else {
        // Hydrate blob URLs for local image items inside boards
        for (const b of initialBoards) {
          for (const it of b.items) {
            if (it.type === 'image' && it.localBlobId) {
              const u = await idbGetBlobUrl(it.localBlobId)
              if (u) {
                it.src = u
                urls[it.localBlobId] = u
              }
            }
          }
        }
        setUploadUrls((prev) => ({ ...prev, ...urls }))
      }

      if (!cancelled) {
        setBoards(initialBoards)
        setActiveBoardId(initialBoards[0].id)
        setReady(true)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [])

  // Debounced persist active board to IndexedDB
  useEffect(() => {
    if (!ready || !activeBoard) return
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(() => {
      idbSaveBoard(activeBoard).catch(() => undefined)
    }, 350)
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
    }
  }, [ready, activeBoard])

  const patchActiveBoard = useCallback((fn: (board: BoardDocument) => BoardDocument) => {
    setBoards((prev) =>
      prev.map((b) => {
        if (b.id !== activeBoardRef.current.id) return b
        const next = fn(b)
        return { ...next, updatedAt: Date.now() }
      })
    )
  }, [])

  const pushUndoSnapshot = useCallback((items: CanvasItem[]) => {
    const clone = JSON.parse(JSON.stringify(items)) as CanvasItem[]
    undoStackRef.current.push(clone)
    if (undoStackRef.current.length > MAX_HISTORY) undoStackRef.current.shift()
    redoStackRef.current = []
    setHistoryTick((t) => t + 1)
  }, [])

  const commitHistory = useCallback(() => {
    pushUndoSnapshot(activeBoardRef.current.items)
  }, [pushUndoSnapshot])

  const updateItems = useCallback(
    (updater: (items: CanvasItem[]) => CanvasItem[], recordHistory = false) => {
      if (recordHistory) {
        pushUndoSnapshot(activeBoardRef.current.items)
      }
      patchActiveBoard((b) => ({ ...b, items: updater(b.items) }))
    },
    [patchActiveBoard, pushUndoSnapshot]
  )

  const undo = useCallback(() => {
    const prev = undoStackRef.current.pop()
    if (!prev) return
    const curClone = JSON.parse(JSON.stringify(activeBoardRef.current.items)) as CanvasItem[]
    redoStackRef.current.push(curClone)
    patchActiveBoard((b) => ({ ...b, items: prev }))
    setSelectedIds([])
    setCropItemId(null)
    setHistoryTick((t) => t + 1)
    notify('已撤销', 'info')
  }, [patchActiveBoard, notify])

  const redo = useCallback(() => {
    const next = redoStackRef.current.pop()
    if (!next) return
    const curClone = JSON.parse(JSON.stringify(activeBoardRef.current.items)) as CanvasItem[]
    undoStackRef.current.push(curClone)
    patchActiveBoard((b) => ({ ...b, items: next }))
    setSelectedIds([])
    setCropItemId(null)
    setHistoryTick((t) => t + 1)
    notify('已重做', 'info')
  }, [patchActiveBoard, notify])

  const setCamera = useCallback(
    (cam: CameraState | ((prev: CameraState) => CameraState)) => {
      patchActiveBoard((b) => ({
        ...b,
        camera: typeof cam === 'function' ? cam(b.camera) : cam,
      }))
    },
    [patchActiveBoard]
  )

  const fitAll = useCallback(() => {
    const cam = computeFitCamera(activeBoardRef.current.items, viewportSize.width, viewportSize.height, 72)
    setCamera(cam)
  }, [setCamera, viewportSize])

  const resetZoom = useCallback(() => {
    setCamera((prev) => {
      const cx = viewportSize.width / 2
      const cy = viewportSize.height / 2
      const wx = (cx - prev.x) / prev.zoom
      const wy = (cy - prev.y) / prev.zoom
      return { x: cx - wx, y: cy - wy, zoom: 1 }
    })
  }, [setCamera, viewportSize])

  const getSpawnWorldPos = useCallback(
    (worldPos?: { x: number; y: number }) => {
      if (worldPos) return worldPos
      const cam = activeBoardRef.current.camera
      const cx = (viewportSize.width / 2 - cam.x) / cam.zoom
      const cy = (viewportSize.height / 2 - cam.y) / cam.zoom
      const jitter = (activeBoardRef.current.items.length % 6) * 28 - 56
      return { x: cx + jitter, y: cy + jitter }
    },
    [viewportSize]
  )

  const addImageAsset = useCallback(
    async (payload: DragAssetPayload, worldPos?: { x: number; y: number }) => {
      const resolvedSrc = resolveAssetUrl(payload.src, settingsRef.current, serverStatusRef.current)
      const resolvedThumb = payload.thumbSrc
        ? resolveAssetUrl(payload.thumbSrc, settingsRef.current, serverStatusRef.current)
        : undefined
      let natW = payload.naturalWidth || 0
      let natH = payload.naturalHeight || 0
      if (!natW || !natH) {
        const size = await getImageNaturalSize(resolvedSrc)
        natW = size.width
        natH = size.height
      }
      const targetH = Math.min(440, Math.max(260, natH))
      const aspect = natW > 0 && natH > 0 ? natW / natH : 0.75
      let width = Math.round(targetH * aspect)
      let height = Math.round(targetH)
      if (width > 560) {
        width = 560
        height = Math.round(width / aspect)
      }
      const pos = getSpawnWorldPos(worldPos)
      const maxZ = activeBoardRef.current.items.reduce((m, i) => Math.max(m, i.zIndex), 0)
      const newItem: ImageBoardItem = {
        id: createId('img'),
        type: 'image',
        src: payload.src,
        thumbSrc: payload.thumbSrc,
        label: payload.label,
        x: Math.round(pos.x - width / 2),
        y: Math.round(pos.y - height / 2),
        width,
        height,
        naturalWidth: natW,
        naturalHeight: natH,
        rotation: 0,
        zIndex: maxZ + 1,
        opacity: 1,
        flipH: false,
        flipV: false,
        grayscale: false,
        gridMode: 'none',
        locked: false,
        crop: { x: 0, y: 0, w: 1, h: 1 },
        palette: payload.palette,
        poseMeta: payload.poseMeta,
        sourceKey: payload.sourceKey,
      }
      // Keep resolvedSrc if it's already blob/data/http, else keep relative src so LAN/online mode switches work dynamically
      if (/^(blob:|data:)/i.test(payload.src)) {
        newItem.src = payload.src
      }
      updateItems((items) => [...items, newItem], true)
      setSelectedIds([newItem.id])
      notify(`已添加「${payload.label}」`, 'success')
      void resolvedThumb
    },
    [getSpawnWorldPos, updateItems, notify]
  )

  const addLocalFiles = useCallback(
    async (files: FileList | File[], worldPos?: { x: number; y: number }) => {
      const list = Array.from(files).filter((f) => f.type.startsWith('image/'))
      if (list.length === 0) {
        notify('未检测到图片文件', 'error')
        return
      }
      const basePos = getSpawnWorldPos(worldPos)
      const maxZStart = activeBoardRef.current.items.reduce((m, i) => Math.max(m, i.zIndex), 0)
      const newBoardItems: ImageBoardItem[] = []
      const newUploads: UploadedLocalImage[] = []
      const newUrls: Record<string, string> = {}

      for (let idx = 0; idx < list.length; idx++) {
        const file = list[idx]
        const blobId = createId('blob')
        const url = await idbSaveBlob(blobId, file)
        newUrls[blobId] = url
        const { width: natW, height: natH } = await getImageNaturalSize(url)
        const aspect = natW > 0 && natH > 0 ? natW / natH : 1
        const height = 380
        const width = Math.max(160, Math.min(600, Math.round(height * aspect)))
        const offset = idx * 32

        const uploadRec: UploadedLocalImage = {
          id: createId('up'),
          blobId,
          name: file.name || `粘贴图片 ${idx + 1}`,
          width: natW,
          height: natH,
          addedAt: Date.now(),
          mimeType: file.type || 'image/png',
          size: file.size || 0,
        }
        await idbPutUpload(uploadRec)
        newUploads.push(uploadRec)

        newBoardItems.push({
          id: createId('img'),
          type: 'image',
          src: url,
          localBlobId: blobId,
          label: uploadRec.name,
          x: Math.round(basePos.x - width / 2 + offset),
          y: Math.round(basePos.y - height / 2 + offset),
          width,
          height,
          naturalWidth: natW,
          naturalHeight: natH,
          rotation: 0,
          zIndex: maxZStart + idx + 1,
          opacity: 1,
          flipH: false,
          flipV: false,
          grayscale: false,
          gridMode: 'none',
          locked: false,
          crop: { x: 0, y: 0, w: 1, h: 1 },
        })
      }

      setUploadUrls((prev) => ({ ...prev, ...newUrls }))
      setUploads((prev) => [...newUploads, ...prev])
      updateItems((items) => [...items, ...newBoardItems], true)
      setSelectedIds(newBoardItems.map((i) => i.id))
      notify(`已导入 ${newBoardItems.length} 张本地图片`, 'success')
    },
    [getSpawnWorldPos, updateItems, notify]
  )

  const addNote = useCallback(
    (worldPos?: { x: number; y: number }) => {
      const pos = getSpawnWorldPos(worldPos)
      const maxZ = activeBoardRef.current.items.reduce((m, i) => Math.max(m, i.zIndex), 0)
      const note: NoteBoardItem = {
        id: createId('note'),
        type: 'note',
        text: '双击编辑画画笔记\n• 动态线 / 重心\n• 光影方向',
        x: Math.round(pos.x - 110),
        y: Math.round(pos.y - 75),
        width: 220,
        height: 150,
        rotation: 0,
        zIndex: maxZ + 1,
        color: '#fef08a',
        fontSize: 15,
        locked: false,
      }
      updateItems((items) => [...items, note], true)
      setSelectedIds([note.id])
    },
    [getSpawnWorldPos, updateItems]
  )

  const deleteSelected = useCallback(() => {
    if (selectedIds.length === 0) return
    const idSet = new Set(selectedIds)
    updateItems((items) => items.filter((i) => !idSet.has(i.id) || i.locked), true)
    setSelectedIds([])
    setCropItemId(null)
  }, [selectedIds, updateItems])

  const duplicateSelected = useCallback(() => {
    if (selectedIds.length === 0) return
    const idSet = new Set(selectedIds)
    const maxZ = activeBoardRef.current.items.reduce((m, i) => Math.max(m, i.zIndex), 0)
    const copies: CanvasItem[] = []
    activeBoardRef.current.items.forEach((it, idx) => {
      if (idSet.has(it.id)) {
        const clone = JSON.parse(JSON.stringify(it)) as CanvasItem
        clone.id = createId(it.type === 'image' ? 'img' : 'note')
        clone.x += 28
        clone.y += 28
        clone.locked = false
        clone.zIndex = maxZ + idx + 1
        copies.push(clone)
      }
    })
    if (copies.length > 0) {
      updateItems((items) => [...items, ...copies], true)
      setSelectedIds(copies.map((c) => c.id))
    }
  }, [selectedIds, updateItems])

  const togglePoseDepthForItem = useCallback(
    (id: string) => {
      updateItems(
        (items) =>
          items.map((it) => {
            if (it.id !== id || it.type !== 'image' || !it.poseMeta) return it
            const nextDepth = !it.poseMeta.useDepth
            const fakePose = { 缩略图: it.poseMeta.thumb, 原图: it.poseMeta.full }
            return {
              ...it,
              src: poseFullRelative(fakePose, nextDepth),
              thumbSrc: poseThumbRelative(fakePose, nextDepth),
              poseMeta: { ...it.poseMeta, useDepth: nextDepth },
            }
          }),
        true
      )
    },
    [updateItems]
  )

  const bringLayer = useCallback(
    (mode: 'front' | 'back' | 'forward' | 'backward') => {
      if (selectedIds.length === 0) return
      const idSet = new Set(selectedIds)
      updateItems((items) => {
        const sorted = [...items].sort((a, b) => a.zIndex - b.zIndex)
        if (mode === 'front') {
          const rest = sorted.filter((i) => !idSet.has(i.id))
          const sel = sorted.filter((i) => idSet.has(i.id))
          return [...rest, ...sel].map((it, idx) => ({ ...it, zIndex: idx + 1 }))
        }
        if (mode === 'back') {
          const sel = sorted.filter((i) => idSet.has(i.id))
          const rest = sorted.filter((i) => !idSet.has(i.id))
          return [...sel, ...rest].map((it, idx) => ({ ...it, zIndex: idx + 1 }))
        }
        const delta = mode === 'forward' ? 1.5 : -1.5
        return sorted
          .map((it) => ({ ...it, zIndex: it.zIndex + (idSet.has(it.id) ? delta : 0) }))
          .sort((a, b) => a.zIndex - b.zIndex)
          .map((it, idx) => ({ ...it, zIndex: idx + 1 }))
      }, true)
    },
    [selectedIds, updateItems]
  )

  const packGrid = useCallback(() => {
    if (activeBoardRef.current.items.length === 0) return
    const nextItems = packItemsGrid(activeBoardRef.current.items, 24)
    pushUndoSnapshot(activeBoardRef.current.items)
    patchActiveBoard((b) => ({ ...b, items: nextItems }))
    const cam = computeFitCamera(nextItems, viewportSize.width, viewportSize.height, 72)
    setCamera(cam)
    notify('已自动整齐排布', 'success')
  }, [pushUndoSnapshot, patchActiveBoard, viewportSize, setCamera, notify])

  const alignRow = useCallback(() => {
    if (selectedIds.length < 2) return
    const idSet = new Set(selectedIds)
    updateItems((items) => {
      const sel = items.filter((i) => idSet.has(i.id) && !i.locked).sort((a, b) => a.x - b.x)
      if (sel.length < 2) return items
      const baseY = sel.reduce((s, i) => s + i.y, 0) / sel.length
      let curX = sel[0].x
      const posMap = new Map<string, { x: number; y: number }>()
      for (const it of sel) {
        const w = it.type === 'image' ? it.width * it.crop.w : it.width
        posMap.set(it.id, { x: Math.round(curX), y: Math.round(baseY) })
        curX += w + 20
      }
      return items.map((it) => {
        const p = posMap.get(it.id)
        return p ? { ...it, x: p.x, y: p.y } : it
      })
    }, true)
  }, [selectedIds, updateItems])

  const normalizeHeight = useCallback(() => {
    if (selectedIds.length < 2) return
    const idSet = new Set(selectedIds)
    updateItems((items) => {
      const sel = items.filter((i): i is ImageBoardItem => i.type === 'image' && idSet.has(i.id) && !i.locked)
      if (sel.length < 2) return items
      const avgH = sel.reduce((s, i) => s + i.height * i.crop.h, 0) / sel.length
      return items.map((it) => {
        if (it.type !== 'image' || !idSet.has(it.id) || it.locked) return it
        const aspect = it.width / Math.max(1, it.height)
        const nextH = Math.round(avgH / Math.max(0.05, it.crop.h))
        return { ...it, width: Math.round(nextH * aspect), height: nextH }
      })
    }, true)
  }, [selectedIds, updateItems])

  const addSwatches = useCallback(
    (colors: string[]) => {
      if (colors.length === 0) return
      patchActiveBoard((b) => {
        const upper = colors.map((c) => c.toUpperCase())
        const next = [...upper, ...b.swatches.filter((c) => !upper.includes(c.toUpperCase()))].slice(0, 20)
        return { ...b, swatches: next }
      })
    },
    [patchActiveBoard]
  )

  const removeSwatch = useCallback(
    (hex: string) => {
      patchActiveBoard((b) => ({
        ...b,
        swatches: b.swatches.filter((c) => c.toUpperCase() !== hex.toUpperCase()),
      }))
    },
    [patchActiveBoard]
  )

  const clearSwatches = useCallback(() => {
    patchActiveBoard((b) => ({ ...b, swatches: [] }))
  }, [patchActiveBoard])

  const setBgMode = useCallback(
    (bgMode: BoardBgMode) => patchActiveBoard((b) => ({ ...b, bgMode })),
    [patchActiveBoard]
  )

  const toggleGlobalGrayscale = useCallback(
    () => patchActiveBoard((b) => ({ ...b, globalGrayscale: !b.globalGrayscale })),
    [patchActiveBoard]
  )

  const createBoard = useCallback(
    (name?: string) => {
      const nb = createEmptyBoard(name || `参考板 ${boards.length + 1}`)
      nb.camera = { x: Math.round(viewportSize.width / 2), y: Math.round(viewportSize.height / 2), zoom: 1 }
      setBoards((prev) => [nb, ...prev])
      setActiveBoardId(nb.id)
      setSelectedIds([])
      setCropItemId(null)
      undoStackRef.current = []
      redoStackRef.current = []
      idbSaveBoard(nb).catch(() => undefined)
      notify(`已新建「${nb.name}」`, 'success')
    },
    [boards.length, viewportSize, notify]
  )

  const switchBoard = useCallback((id: string) => {
    setActiveBoardId(id)
    setSelectedIds([])
    setCropItemId(null)
    undoStackRef.current = []
    redoStackRef.current = []
    setHistoryTick((t) => t + 1)
  }, [])

  const renameBoard = useCallback((id: string, name: string) => {
    const trimmed = name.trim()
    if (!trimmed) return
    setBoards((prev) => prev.map((b) => (b.id === id ? { ...b, name: trimmed, updatedAt: Date.now() } : b)))
  }, [])

  const duplicateBoard = useCallback(
    (id: string) => {
      const src = boards.find((b) => b.id === id)
      if (!src) return
      const copy = JSON.parse(JSON.stringify(src)) as BoardDocument
      copy.id = createId('board')
      copy.name = `${src.name} 副本`
      copy.createdAt = Date.now()
      copy.updatedAt = Date.now()
      setBoards((prev) => [copy, ...prev])
      setActiveBoardId(copy.id)
      idbSaveBoard(copy).catch(() => undefined)
      notify(`已复制画板「${copy.name}」`, 'success')
    },
    [boards, notify]
  )

  const deleteBoard = useCallback(
    (id: string) => {
      if (boards.length <= 1) {
        notify('至少需要保留一个参考板', 'error')
        return
      }
      setBoards((prev) => {
        const next = prev.filter((b) => b.id !== id)
        if (activeBoardId === id && next[0]) setActiveBoardId(next[0].id)
        return next
      })
      idbDeleteBoard(id).catch(() => undefined)
      setSelectedIds([])
      notify('已删除画板', 'info')
    },
    [boards.length, activeBoardId, notify]
  )

  const exportBoardJson = useCallback(() => {
    const payload = {
      format: 'refboard-v1',
      exportedAt: Date.now(),
      board: {
        ...activeBoardRef.current,
        items: activeBoardRef.current.items.filter((i) => i.type === 'note' || !i.localBlobId),
      },
    }
    return JSON.stringify(payload, null, 2)
  }, [])

  const importBoardJson = useCallback(
    (jsonText: string) => {
      try {
        const parsed = JSON.parse(jsonText)
        const raw: BoardDocument | undefined = parsed?.board || (Array.isArray(parsed?.items) ? parsed : undefined)
        if (!raw || !Array.isArray(raw.items)) throw new Error('无效的画板文件')
        const imported: BoardDocument = {
          ...createEmptyBoard(raw.name ? `${raw.name} (导入)` : '导入的参考板'),
          ...raw,
          id: createId('board'),
          updatedAt: Date.now(),
        }
        setBoards((prev) => [imported, ...prev])
        setActiveBoardId(imported.id)
        idbSaveBoard(imported).catch(() => undefined)
        notify(`已导入画板「${imported.name}」`, 'success')
      } catch (err) {
        notify(err instanceof Error ? err.message : '导入失败', 'error')
      }
    },
    [notify]
  )

  const pushBoardsToLan = useCallback(async () => {
    const apiBase = getApiBase(settingsRef.current)
    const cleanBoards = boards.map((b) => ({
      ...b,
      items: b.items.filter((i) => i.type === 'note' || !i.localBlobId),
    }))
    const res = await fetch(`${apiBase}/api/boards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ boards: cleanBoards, updatedAt: Date.now() }),
    })
    if (!res.ok) throw new Error(`同步失败 HTTP ${res.status}`)
    notify('已将画板同步到局域网服务（在线/图库引用）', 'success')
  }, [boards, notify])

  const pullBoardsFromLan = useCallback(async () => {
    const apiBase = getApiBase(settingsRef.current)
    const res = await fetch(`${apiBase}/api/boards`, { cache: 'no-store' })
    if (!res.ok) throw new Error(`拉取失败 HTTP ${res.status}`)
    const data = await res.json()
    if (!Array.isArray(data.boards) || data.boards.length === 0) {
      notify('局域网服务上暂无已同步的画板', 'info')
      return
    }
    const existingIds = new Set(boards.map((b) => b.id))
    const merged: BoardDocument[] = [...boards]
    for (const remote of data.boards as BoardDocument[]) {
      const idx = merged.findIndex((b) => b.id === remote.id)
      if (idx >= 0) {
        if (remote.updatedAt > merged[idx].updatedAt) merged[idx] = remote
      } else if (!existingIds.has(remote.id)) {
        merged.push(remote)
      }
    }
    merged.sort((a, b) => b.updatedAt - a.updatedAt)
    setBoards(merged)
    for (const b of merged) {
      await idbSaveBoard(b)
    }
    setActiveBoardId(merged[0].id)
    notify(`已同步 ${data.boards.length} 个画板`, 'success')
  }, [boards, notify])

  const applyTwoWayResult = useCallback(
    (result: Awaited<ReturnType<typeof runTwoWaySync>>, label: string) => {
      setBoards(result.boards)
      setFavorites(result.favorites)
      setUploads(result.uploads)
      setUploadUrls(result.uploadUrls)
      if (result.boards.length > 0 && !result.boards.some((b) => b.id === activeBoardRef.current.id)) {
        setActiveBoardId(result.boards[0].id)
      }
      setSettings((prev) => {
        const next = { ...prev, lastSyncAt: Date.now() }
        idbSaveSettings(next).catch(() => undefined)
        return next
      })
      notify(
        `${label}双向同步完成：上传 ${result.uploadedCount} 张、拉取 ${result.downloadedCount} 张素材，共 ${result.boardCount} 个画板`,
        'success'
      )
    },
    [notify]
  )

  const syncWithLan = useCallback(
    async (onProgress?: (msg: string) => void) => {
      const apiBase = getApiBase(settingsRef.current)
      const transport = createLanSyncTransport(apiBase)
      const result = await runTwoWaySync(
        transport,
        {
          boards: activeBoardRef.current ? boards : [],
          favorites,
          uploads,
          uploadUrls,
        },
        onProgress
      )
      applyTwoWayResult(result, '局域网')
    },
    [boards, favorites, uploads, uploadUrls, applyTwoWayResult]
  )

  const syncWithGoogleDrive = useCallback(
    async (urlOverride?: string, tokenOverride?: string, onProgress?: (msg: string) => void) => {
      const url = (urlOverride ?? settingsRef.current.gdriveUrl ?? '').trim()
      const token = (tokenOverride ?? settingsRef.current.gdriveToken ?? '').trim()
      if (!url) throw new Error('请先填写 Google Apps Script Web App 链接')
      const useLocalProxy = Boolean(serverStatusRef.current.ok && serverStatusRef.current.hasOnlineProxy)
      const transport = createGDriveSyncTransport(url, token, useLocalProxy)
      const result = await runTwoWaySync(
        transport,
        {
          boards,
          favorites,
          uploads,
          uploadUrls,
        },
        onProgress
      )
      applyTwoWayResult(result, 'Google Drive ')
    },
    [boards, favorites, uploads, uploadUrls, applyTwoWayResult]
  )

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch }
      idbSaveSettings(next).catch(() => undefined)
      return next
    })
  }, [])

  const refreshServerStatus = useCallback(async (lanUrlOverride?: string) => {
    const status = await probeServerStatus(lanUrlOverride ?? (settingsRef.current.lanUrl || undefined))
    setServerStatus(status)
    return status
  }, [])

  const toggleFavorite = useCallback(
    (fav: Omit<FavoriteRecord, 'addedAt'>) => {
      setFavorites((prev) => {
        const exists = prev.some((f) => f.key === fav.key)
        if (exists) {
          idbDeleteFavorite(fav.key).catch(() => undefined)
          notify('已取消收藏', 'info')
          return prev.filter((f) => f.key !== fav.key)
        }
        const rec: FavoriteRecord = { ...fav, addedAt: Date.now() }
        idbPutFavorite(rec).catch(() => undefined)
        notify(`已收藏「${fav.title}」`, 'success')
        return [rec, ...prev]
      })
    },
    [notify]
  )

  const isFavorite = useCallback((key: string) => favorites.some((f) => f.key === key), [favorites])

  const deleteUpload = useCallback(
    async (upload: UploadedLocalImage) => {
      await idbDeleteUpload(upload.id)
      setUploads((prev) => prev.filter((u) => u.id !== upload.id))
      notify(`已从本地列表移除「${upload.name}」`, 'info')
    },
    [notify]
  )

  const [, setOfflineTick] = useState(0)
  useEffect(() => subscribeOfflineState(() => setOfflineTick((t) => t + 1)), [])

  const getBoardDisplayItemUrl = useCallback(
    (item: ImageBoardItem) => {
      if (item.localBlobId && uploadUrls[item.localBlobId]) {
        return uploadUrls[item.localBlobId]
      }
      return resolveAssetUrl(item.src, settings, serverStatus, item.thumbSrc)
    },
    [uploadUrls, settings, serverStatus]
  )

  const value: BoardContextValue = {
    ready,
    boards,
    activeBoard,
    selectedIds,
    activeTool,
    cropItemId,
    settings,
    serverStatus,
    favorites,
    uploads,
    uploadUrls,
    toasts,
    canUndo: historyTick >= 0 && undoStackRef.current.length > 0,
    canRedo: historyTick >= 0 && redoStackRef.current.length > 0,
    viewportSize,
    setViewportSize,
    notify,
    setSelectedIds,
    setActiveTool,
    setCropItemId,
    setCamera,
    fitAll,
    resetZoom,
    addImageAsset,
    addLocalFiles,
    addNote,
    updateItems,
    commitHistory,
    deleteSelected,
    duplicateSelected,
    togglePoseDepthForItem,
    bringLayer,
    packGrid,
    alignRow,
    normalizeHeight,
    addSwatches,
    removeSwatch,
    clearSwatches,
    setBgMode,
    toggleGlobalGrayscale,
    createBoard,
    switchBoard,
    renameBoard,
    duplicateBoard,
    deleteBoard,
    importBoardJson,
    exportBoardJson,
    pushBoardsToLan,
    pullBoardsFromLan,
    syncWithLan,
    syncWithGoogleDrive,
    undo,
    redo,
    updateSettings,
    refreshServerStatus,
    toggleFavorite,
    isFavorite,
    deleteUpload,
    getBoardDisplayItemUrl,
  }

  return <BoardContext.Provider value={value}>{children}</BoardContext.Provider>
}

export function useBoard(): BoardContextValue {
  const ctx = useContext(BoardContext)
  if (!ctx) throw new Error('useBoard must be used inside BoardProvider')
  return ctx
}
