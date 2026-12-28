import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useBoard } from '../../store/boardStore'
import type { CanvasItem, DragAssetPayload, GridMode, ImageBoardItem, NoteBoardItem } from '../../types/board'
import { sampleColorFromImageAt } from '../../lib/colorTools'

interface PointerInfo {
  x: number
  y: number
}

interface DragState {
  mode: 'pan' | 'move' | 'resize' | 'rotate' | 'marquee' | 'crop'
  pointerId: number
  startClientX: number
  startClientY: number
  startCamX: number
  startCamY: number
  itemId?: string
  handle?: string
  startItems?: Map<string, CanvasItem>
  centerScreenX?: number
  centerScreenY?: number
  startAngle?: number
  startRotation?: number
  historyPushed?: boolean
}

const GridOverlay: React.FC<{ mode: GridMode }> = ({ mode }) => {
  if (mode === 'none') return null
  return (
    <svg
      className="absolute inset-0 w-full h-full pointer-events-none"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
    >
      {mode === 'thirds' && (
        <>
          <line x1="33.33" y1="0" x2="33.33" y2="100" stroke="rgba(245,158,11,0.75)" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
          <line x1="66.66" y1="0" x2="66.66" y2="100" stroke="rgba(245,158,11,0.75)" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
          <line x1="0" y1="33.33" x2="100" y2="33.33" stroke="rgba(245,158,11,0.75)" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
          <line x1="0" y1="66.66" x2="100" y2="66.66" stroke="rgba(245,158,11,0.75)" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
        </>
      )}
      {mode === 'grid4' && (
        <>
          {[25, 50, 75].map((p) => (
            <React.Fragment key={p}>
              <line x1={p} y1="0" x2={p} y2="100" stroke={p === 50 ? 'rgba(56,189,248,0.85)' : 'rgba(56,189,248,0.45)'} strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
              <line x1="0" y1={p} x2="100" y2={p} stroke={p === 50 ? 'rgba(56,189,248,0.85)' : 'rgba(56,189,248,0.45)'} strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
            </React.Fragment>
          ))}
        </>
      )}
      {mode === 'grid8' && (
        <>
          {[12.5, 25, 37.5, 50, 62.5, 75, 87.5].map((p) => (
            <React.Fragment key={p}>
              <line x1={p} y1="0" x2={p} y2="100" stroke={p === 50 ? 'rgba(56,189,248,0.85)' : 'rgba(255,255,255,0.32)'} strokeWidth="0.5" vectorEffect="non-scaling-stroke" />
              <line x1="0" y1={p} x2="100" y2={p} stroke={p === 50 ? 'rgba(56,189,248,0.85)' : 'rgba(255,255,255,0.32)'} strokeWidth="0.5" vectorEffect="non-scaling-stroke" />
            </React.Fragment>
          ))}
        </>
      )}
      {mode === 'diagonal' && (
        <>
          <line x1="0" y1="0" x2="100" y2="100" stroke="rgba(251,113,133,0.7)" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
          <line x1="100" y1="0" x2="0" y2="100" stroke="rgba(251,113,133,0.7)" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
          <line x1="50" y1="0" x2="50" y2="100" stroke="rgba(251,113,133,0.4)" strokeWidth="0.5" vectorEffect="non-scaling-stroke" />
          <line x1="0" y1="50" x2="100" y2="50" stroke="rgba(251,113,133,0.4)" strokeWidth="0.5" vectorEffect="non-scaling-stroke" />
        </>
      )}
    </svg>
  )
}

export const InfiniteCanvas: React.FC = () => {
  const {
    activeBoard,
    selectedIds,
    setSelectedIds,
    activeTool,
    setActiveTool,
    cropItemId,
    setCropItemId,
    setCamera,
    updateItems,
    commitHistory,
    addImageAsset,
    addLocalFiles,
    addSwatches,
    fitAll,
    undo,
    redo,
    notify,
    setViewportSize,
    getBoardDisplayItemUrl,
  } = useBoard()

  const containerRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const pointersRef = useRef<Map<number, PointerInfo>>(new Map())
  const pinchRef = useRef<{ dist: number; midX: number; midY: number; startZoom: number; startX: number; startY: number } | null>(null)
  const gestureRef = useRef<{ startTs: number; maxPointers: number; moved: boolean; startPts: Map<number, PointerInfo> } | null>(null)
  const lastTapRef = useRef<{ ts: number; x: number; y: number } | null>(null)
  const spacePressedRef = useRef(false)

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [loupe, setLoupe] = useState<{ x: number; y: number; hex: string } | null>(null)

  const cameraRef = useRef(activeBoard.camera)
  cameraRef.current = activeBoard.camera

  const activeBoardRef = useRef(activeBoard)
  activeBoardRef.current = activeBoard

  // Track viewport dimensions
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = () => {
      const r = el.getBoundingClientRect()
      setViewportSize(Math.round(r.width), Math.round(r.height))
    }
    update()
    const obs = new ResizeObserver(update)
    obs.observe(el)
    return () => obs.disconnect()
  }, [setViewportSize])

  // Spacebar temporary pan
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTypingTarget(e.target)) {
        spacePressedRef.current = true
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spacePressedRef.current = false
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])

  function isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false
    return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable
  }

  const clientToLocal = useCallback((clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect()
    return {
      x: clientX - (rect?.left || 0),
      y: clientY - (rect?.top || 0),
    }
  }, [])

  const clientToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const local = clientToLocal(clientX, clientY)
      const cam = cameraRef.current
      return {
        x: (local.x - cam.x) / cam.zoom,
        y: (local.y - cam.y) / cam.zoom,
      }
    },
    [clientToLocal]
  )

  // Wheel zoom (zoom toward cursor)
  const onWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault()
      const local = clientToLocal(e.clientX, e.clientY)
      const cam = cameraRef.current
      if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
        setCamera({ ...cam, x: cam.x - e.deltaY, y: cam.y })
        return
      }
      const zoomFactor = e.deltaY < 0 ? 1.12 : 1 / 1.12
      const nextZoom = Math.max(0.06, Math.min(8, cam.zoom * zoomFactor))
      const wx = (local.x - cam.x) / cam.zoom
      const wy = (local.y - cam.y) / cam.zoom
      setCamera({
        x: local.x - wx * nextZoom,
        y: local.y - wy * nextZoom,
        zoom: nextZoom,
      })
    },
    [clientToLocal, setCamera]
  )

  const handleEyedropperSample = useCallback(
    async (item: ImageBoardItem, clientX: number, clientY: number, commit: boolean) => {
      const world = clientToWorld(clientX, clientY)
      const displayW = item.width * item.crop.w
      const displayH = item.height * item.crop.h
      const cx = item.x + displayW / 2
      const cy = item.y + displayH / 2
      const rad = (-item.rotation * Math.PI) / 180
      const dx = world.x - cx
      const dy = world.y - cy
      let lx = dx * Math.cos(rad) - dy * Math.sin(rad) + displayW / 2
      let ly = dx * Math.sin(rad) + dy * Math.cos(rad) + displayH / 2
      if (item.flipH) lx = displayW - lx
      if (item.flipV) ly = displayH - ly
      const normX = item.crop.x + (Math.max(0, Math.min(displayW, lx)) / Math.max(1, displayW)) * item.crop.w
      const normY = item.crop.y + (Math.max(0, Math.min(displayH, ly)) / Math.max(1, displayH)) * item.crop.h

      const url = getBoardDisplayItemUrl(item)
      try {
        const { hex } = await sampleColorFromImageAt(url, normX, normY)
        const local = clientToLocal(clientX, clientY)
        setLoupe({ x: local.x, y: local.y, hex })
        if (commit) {
          addSwatches([hex])
          try {
            await navigator.clipboard.writeText(hex)
          } catch {
            // clipboard may be blocked in non-HTTPS LAN
          }
          notify(`已吸取颜色 ${hex}（已加入色卡并复制）`, 'success')
          setActiveTool('select')
          setLoupe(null)
        }
      } catch {
        if (commit) {
          notify('该外链图片受跨域限制无法吸色（建议先保存到本地或使用离线图库）', 'error')
        }
      }
    },
    [clientToWorld, clientToLocal, getBoardDisplayItemUrl, addSwatches, notify, setActiveTool]
  )

  // Background pointer down
  const onCanvasPointerDown = (e: React.PointerEvent) => {
    if (isTypingTarget(e.target)) return
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })

    // Track multi-finger quick-tap gestures (Procreate: 2-finger undo, 3-finger redo)
    if (e.pointerType === 'touch') {
      if (!gestureRef.current || pointersRef.current.size === 1) {
        gestureRef.current = {
          startTs: Date.now(),
          maxPointers: pointersRef.current.size,
          moved: false,
          startPts: new Map([[e.pointerId, { x: e.clientX, y: e.clientY }]]),
        }
      } else {
        gestureRef.current.maxPointers = Math.max(gestureRef.current.maxPointers, pointersRef.current.size)
        gestureRef.current.startPts.set(e.pointerId, { x: e.clientX, y: e.clientY })
      }
    }

    // Touch pinch start when 2 pointers are active
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values())
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      const mid = clientToLocal((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2)
      pinchRef.current = {
        dist: Math.max(10, dist),
        midX: mid.x,
        midY: mid.y,
        startZoom: cameraRef.current.zoom,
        startX: cameraRef.current.x,
        startY: cameraRef.current.y,
      }
      dragRef.current = null
      return
    }

    if (e.button === 1 || e.button === 2 || spacePressedRef.current || activeTool === 'pan' || e.pointerType === 'touch') {
      dragRef.current = {
        mode: 'pan',
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startCamX: cameraRef.current.x,
        startCamY: cameraRef.current.y,
      }
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      return
    }

    if (activeTool === 'eyedropper') {
      return
    }

    // Desktop left-drag on blank area -> marquee select
    setSelectedIds([])
    setCropItemId(null)
    setEditingNoteId(null)
    const local = clientToLocal(e.clientX, e.clientY)
    setMarquee({ x1: local.x, y1: local.y, x2: local.x, y2: local.y })
    dragRef.current = {
      mode: 'marquee',
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCamX: local.x,
      startCamY: local.y,
    }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  const onItemPointerDown = (e: React.PointerEvent, item: CanvasItem) => {
    if (editingNoteId === item.id) return
    e.stopPropagation()

    // Two-finger pinch override on mobile
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (e.pointerType === 'touch') {
      if (!gestureRef.current || pointersRef.current.size === 1) {
        gestureRef.current = {
          startTs: Date.now(),
          maxPointers: pointersRef.current.size,
          moved: false,
          startPts: new Map([[e.pointerId, { x: e.clientX, y: e.clientY }]]),
        }
      } else {
        gestureRef.current.maxPointers = Math.max(gestureRef.current.maxPointers, pointersRef.current.size)
        gestureRef.current.startPts.set(e.pointerId, { x: e.clientX, y: e.clientY })
      }
    }
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values())
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      const mid = clientToLocal((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2)
      pinchRef.current = {
        dist: Math.max(10, dist),
        midX: mid.x,
        midY: mid.y,
        startZoom: cameraRef.current.zoom,
        startX: cameraRef.current.x,
        startY: cameraRef.current.y,
      }
      dragRef.current = null
      return
    }

    if (e.button === 1 || e.button === 2 || spacePressedRef.current || activeTool === 'pan') {
      dragRef.current = {
        mode: 'pan',
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startCamX: cameraRef.current.x,
        startCamY: cameraRef.current.y,
      }
      containerRef.current?.setPointerCapture(e.pointerId)
      return
    }

    if (activeTool === 'eyedropper' && item.type === 'image') {
      void handleEyedropperSample(item, e.clientX, e.clientY, true)
      return
    }

    let nextSelected: string[]
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      nextSelected = selectedIds.includes(item.id)
        ? selectedIds.filter((id) => id !== item.id)
        : [...selectedIds, item.id]
    } else if (selectedIds.includes(item.id)) {
      nextSelected = selectedIds
    } else {
      nextSelected = [item.id]
    }
    setSelectedIds(nextSelected)

    if (item.locked || cropItemId === item.id) return

    const startItems = new Map<string, CanvasItem>()
    for (const it of activeBoardRef.current.items) {
      if (nextSelected.includes(it.id) && !it.locked) {
        startItems.set(it.id, JSON.parse(JSON.stringify(it)) as CanvasItem)
      }
    }
    dragRef.current = {
      mode: 'move',
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCamX: cameraRef.current.x,
      startCamY: cameraRef.current.y,
      startItems,
      historyPushed: false,
    }
    containerRef.current?.setPointerCapture(e.pointerId)
  }

  const onHandlePointerDown = (e: React.PointerEvent, item: CanvasItem, mode: 'resize' | 'rotate' | 'crop', handle: string) => {
    e.stopPropagation()
    if (item.locked) return
    const displayW = item.type === 'image' ? item.width * item.crop.w : item.width
    const displayH = item.type === 'image' ? item.height * item.crop.h : item.height
    const cam = cameraRef.current
    const rect = containerRef.current?.getBoundingClientRect()
    const centerScreenX = (rect?.left || 0) + cam.x + (item.x + displayW / 2) * cam.zoom
    const centerScreenY = (rect?.top || 0) + cam.y + (item.y + displayH / 2) * cam.zoom

    const startItems = new Map<string, CanvasItem>()
    startItems.set(item.id, JSON.parse(JSON.stringify(item)) as CanvasItem)

    dragRef.current = {
      mode,
      pointerId: e.pointerId,
      itemId: item.id,
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCamX: cam.x,
      startCamY: cam.y,
      centerScreenX,
      centerScreenY,
      startAngle: Math.atan2(e.clientY - centerScreenY, e.clientX - centerScreenX),
      startRotation: item.rotation,
      startItems,
      historyPushed: false,
    }
    containerRef.current?.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }
    if (gestureRef.current && e.pointerType === 'touch') {
      const startPt = gestureRef.current.startPts.get(e.pointerId)
      if (startPt && Math.hypot(e.clientX - startPt.x, e.clientY - startPt.y) > 14) {
        gestureRef.current.moved = true
      }
    }

    // Pinch-to-zoom + two-finger pan
    if (pinchRef.current && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values())
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y))
      const mid = clientToLocal((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2)
      const p = pinchRef.current
      const nextZoom = Math.max(0.06, Math.min(8, p.startZoom * (dist / p.dist)))
      const wx = (p.midX - p.startX) / p.startZoom
      const wy = (p.midY - p.startY) / p.startZoom
      setCamera({
        x: mid.x - wx * nextZoom,
        y: mid.y - wy * nextZoom,
        zoom: nextZoom,
      })
      return
    }

    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return

    const dxScreen = e.clientX - drag.startClientX
    const dyScreen = e.clientY - drag.startClientY
    const cam = cameraRef.current

    if (drag.mode === 'pan') {
      setCamera({ ...cam, x: drag.startCamX + dxScreen, y: drag.startCamY + dyScreen })
      return
    }

    if (drag.mode === 'marquee') {
      const local = clientToLocal(e.clientX, e.clientY)
      setMarquee({ x1: drag.startCamX, y1: drag.startCamY, x2: local.x, y2: local.y })
      return
    }

    if (!drag.historyPushed && Math.hypot(dxScreen, dyScreen) > 2) {
      commitHistory()
      drag.historyPushed = true
    }

    const dxWorld = dxScreen / cam.zoom
    const dyWorld = dyScreen / cam.zoom

    if (drag.mode === 'move' && drag.startItems) {
      updateItems((items) =>
        items.map((it) => {
          const start = drag.startItems?.get(it.id)
          if (!start) return it
          return { ...it, x: Math.round(start.x + dxWorld), y: Math.round(start.y + dyWorld) }
        })
      )
      return
    }

    if (drag.mode === 'resize' && drag.itemId && drag.startItems) {
      const start = drag.startItems.get(drag.itemId)
      if (!start) return
      const handle = drag.handle || 'se'

      updateItems((items) =>
        items.map((it) => {
          if (it.id !== drag.itemId) return it
          if (it.type === 'note' && start.type === 'note') {
            const w = Math.max(120, Math.round(start.width + (handle.includes('e') ? dxWorld : -dxWorld)))
            const h = Math.max(80, Math.round(start.height + (handle.includes('s') ? dyWorld : -dyWorld)))
            return {
              ...it,
              width: w,
              height: h,
              x: handle.includes('w') ? start.x + (start.width - w) : start.x,
              y: handle.includes('n') ? start.y + (start.height - h) : start.y,
            }
          }
          if (it.type === 'image' && start.type === 'image') {
            const dirX = handle.includes('e') ? 1 : -1
            const dirY = handle.includes('s') ? 1 : -1
            const dispStartW = start.width * start.crop.w
            const dispStartH = start.height * start.crop.h
            const ratio = dispStartW / Math.max(1, dispStartH)
            const rawDelta = Math.abs(dxWorld) > Math.abs(dyWorld) ? dxWorld * dirX : dyWorld * dirY * ratio
            const nextDispW = Math.max(80, dispStartW + rawDelta)
            const nextDispH = Math.max(60, nextDispW / ratio)
            const nextW = nextDispW / Math.max(0.05, start.crop.w)
            const nextH = nextDispH / Math.max(0.05, start.crop.h)
            return {
              ...it,
              width: Math.round(nextW),
              height: Math.round(nextH),
              x: handle.includes('w') ? Math.round(start.x + (dispStartW - nextDispW)) : start.x,
              y: handle.includes('n') ? Math.round(start.y + (dispStartH - nextDispH)) : start.y,
            }
          }
          return it
        })
      )
      return
    }

    if (drag.mode === 'rotate' && drag.itemId && drag.centerScreenX !== undefined && drag.centerScreenY !== undefined) {
      const ang = Math.atan2(e.clientY - drag.centerScreenY, e.clientX - drag.centerScreenX)
      let deg = (drag.startRotation || 0) + ((ang - (drag.startAngle || 0)) * 180) / Math.PI
      if (e.shiftKey) {
        deg = Math.round(deg / 15) * 15
      }
      updateItems((items) =>
        items.map((it) => (it.id === drag.itemId ? { ...it, rotation: Math.round(deg * 10) / 10 } : it))
      )
      return
    }

    if (drag.mode === 'crop' && drag.itemId && drag.startItems) {
      const start = drag.startItems.get(drag.itemId)
      if (!start || start.type !== 'image') return
      const handle = drag.handle || 'se'
      const dnx = dxWorld / Math.max(1, start.width)
      const dny = dyWorld / Math.max(1, start.height)
      const c = { ...start.crop }
      const minSize = 0.1

      if (handle.includes('w')) {
        const nextX = Math.max(0, Math.min(c.x + c.w - minSize, c.x + dnx))
        c.w = c.w + (c.x - nextX)
        c.x = nextX
      }
      if (handle.includes('e')) {
        c.w = Math.max(minSize, Math.min(1 - c.x, c.w + dnx))
      }
      if (handle.includes('n')) {
        const nextY = Math.max(0, Math.min(c.y + c.h - minSize, c.y + dny))
        c.h = c.h + (c.y - nextY)
        c.y = nextY
      }
      if (handle.includes('s')) {
        c.h = Math.max(minSize, Math.min(1 - c.y, c.h + dny))
      }
      const nextXPos = start.x + (c.x - start.crop.x) * start.width
      const nextYPos = start.y + (c.y - start.crop.y) * start.height
      updateItems((items) =>
        items.map((it) =>
          it.id === drag.itemId && it.type === 'image'
            ? { ...it, x: Math.round(nextXPos), y: Math.round(nextYPos), crop: c }
            : it
        )
      )
    }
  }

  const onPointerUp = (e: React.PointerEvent) => {
    pointersRef.current.delete(e.pointerId)
    if (pointersRef.current.size < 2) {
      pinchRef.current = null
    }

    // Resolve Procreate-style touch tap gestures once all fingers lift
    if (e.pointerType === 'touch' && pointersRef.current.size === 0 && gestureRef.current) {
      const g = gestureRef.current
      const elapsed = Date.now() - g.startTs
      gestureRef.current = null
      if (!g.moved && elapsed < 260) {
        if (g.maxPointers === 2) {
          undo()
        } else if (g.maxPointers === 3) {
          redo()
        } else if (g.maxPointers === 1 && e.target === containerRef.current) {
          const prev = lastTapRef.current
          const now = Date.now()
          if (prev && now - prev.ts < 300 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 28) {
            lastTapRef.current = null
            fitAll()
          } else {
            lastTapRef.current = { ts: now, x: e.clientX, y: e.clientY }
            setSelectedIds([])
            setCropItemId(null)
            setEditingNoteId(null)
          }
        }
      }
    }

    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return

    if (drag.mode === 'marquee' && marquee) {
      const mx1 = Math.min(marquee.x1, marquee.x2)
      const my1 = Math.min(marquee.y1, marquee.y2)
      const mx2 = Math.max(marquee.x1, marquee.x2)
      const my2 = Math.max(marquee.y1, marquee.y2)
      if (mx2 - mx1 > 6 || my2 - my1 > 6) {
        const cam = cameraRef.current
        const wx1 = (mx1 - cam.x) / cam.zoom
        const wy1 = (my1 - cam.y) / cam.zoom
        const wx2 = (mx2 - cam.x) / cam.zoom
        const wy2 = (my2 - cam.y) / cam.zoom
        const hits = activeBoardRef.current.items
          .filter((it) => {
            const w = it.type === 'image' ? it.width * it.crop.w : it.width
            const h = it.type === 'image' ? it.height * it.crop.h : it.height
            return it.x < wx2 && it.x + w > wx1 && it.y < wy2 && it.y + h > wy1
          })
          .map((it) => it.id)
        setSelectedIds(hits)
      }
      setMarquee(null)
    }

    dragRef.current = null
    try {
      ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
    } catch {
      // ignore if already released
    }
  }

  // Drag & Drop from Library Drawer or OS Explorer
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    if (!dragOver) setDragOver(true)
  }

  const onDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setDragOver(false)
  }

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const worldPos = clientToWorld(e.clientX, e.clientY)

    const rawPayload = e.dataTransfer.getData('application/x-refboard-asset')
    if (rawPayload) {
      try {
        const payload = JSON.parse(rawPayload) as DragAssetPayload
        if (payload.kind === 'refboard-asset') {
          await addImageAsset(payload, worldPos)
          return
        }
      } catch {
        // ignore bad payload
      }
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await addLocalFiles(e.dataTransfer.files, worldPos)
    }
  }

  const bgClass =
    activeBoard.bgMode === 'light'
      ? 'canvas-dots-light'
      : activeBoard.bgMode === 'midgray'
        ? 'canvas-dots-midgray'
        : activeBoard.bgMode === 'transparent'
          ? 'bg-checkerboard'
          : 'canvas-dots-dark'

  const cursorClass =
    activeTool === 'pan' || spacePressedRef.current
      ? 'cursor-grab active:cursor-grabbing'
      : activeTool === 'eyedropper'
        ? 'cursor-crosshair'
        : 'cursor-default'

  const orderedItems = [...activeBoard.items].sort((a, b) => a.zIndex - b.zIndex)

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full overflow-hidden touch-none select-none ${bgClass} ${cursorClass}`}
      onWheel={onWheel}
      onPointerDown={onCanvasPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onContextMenu={(e) => e.preventDefault()}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {/* Empty hint */}
      {orderedItems.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
          <div className="max-w-md rounded-2xl border border-dashed border-zinc-600/60 bg-zinc-950/65 px-6 py-5 text-center backdrop-blur-sm">
            <p className="text-base font-medium text-zinc-200">画板还是空的</p>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">
              从左侧「素材库」拖拽或点击添加参考图，或者直接把电脑里的图片拖进来、按{' '}
              <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-200">Ctrl+V</kbd> 粘贴截图
            </p>
            <p className="mt-1.5 text-[11px] text-zinc-500">
              鼠标滚轮缩放 · 中键/右键/空格拖动 · 手机双指捏合缩放与平移
            </p>
          </div>
        </div>
      )}

      {/* World transform layer */}
      <div
        className="absolute top-0 left-0 origin-top-left will-change-transform"
        style={{
          transform: `translate3d(${activeBoard.camera.x}px, ${activeBoard.camera.y}px, 0) scale(${activeBoard.camera.zoom})`,
        }}
      >
        {orderedItems.map((item) => {
          const isSelected = selectedIds.includes(item.id)
          const isCropping = cropItemId === item.id && item.type === 'image'
          const dispW = item.type === 'image' ? item.width * item.crop.w : item.width
          const dispH = item.type === 'image' ? item.height * item.crop.h : item.height

          return (
            <div
              key={item.id}
              data-item-id={item.id}
              className="absolute group"
              style={{
                left: item.x,
                top: item.y,
                width: dispW,
                height: dispH,
                transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
                zIndex: item.zIndex,
              }}
              onPointerDown={(e) => onItemPointerDown(e, item)}
              onPointerMove={(e) => {
                if (activeTool === 'eyedropper' && item.type === 'image') {
                  void handleEyedropperSample(item, e.clientX, e.clientY, false)
                }
              }}
              onPointerLeave={() => {
                if (activeTool === 'eyedropper') setLoupe(null)
              }}
              onDoubleClick={(e) => {
                e.stopPropagation()
                if (item.type === 'note' && !item.locked) {
                  setEditingNoteId(item.id)
                } else if (item.type === 'image' && !item.locked) {
                  setSelectedIds([item.id])
                  setCropItemId(cropItemId === item.id ? null : item.id)
                }
              }}
            >
              {item.type === 'image' ? (
                <div
                  className="relative w-full h-full overflow-hidden rounded-[2px] shadow-xl shadow-black/40"
                  style={{
                    opacity: item.opacity,
                    filter: activeBoard.globalGrayscale || item.grayscale ? 'grayscale(100%)' : undefined,
                  }}
                >
                  <img
                    src={getBoardDisplayItemUrl(item)}
                    alt={item.label || ''}
                    draggable={false}
                    crossOrigin={
                      /^https?:\/\//i.test(getBoardDisplayItemUrl(item)) &&
                      !getBoardDisplayItemUrl(item).startsWith(window.location.origin)
                        ? 'anonymous'
                        : undefined
                    }
                    className="pointer-events-none select-none max-w-none absolute"
                    style={{
                      width: item.width,
                      height: item.height,
                      left: -item.crop.x * item.width,
                      top: -item.crop.y * item.height,
                      transform:
                        item.flipH || item.flipV
                          ? `scale(${item.flipH ? -1 : 1}, ${item.flipV ? -1 : 1})`
                          : undefined,
                    }}
                  />
                  <GridOverlay mode={item.gridMode} />
                  {item.locked && (
                    <div className="pointer-events-none absolute top-1.5 right-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[10px] text-amber-300">
                      已锁定
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className="w-full h-full rounded-md shadow-xl shadow-black/35 p-3 flex flex-col border border-black/15"
                  style={{ backgroundColor: (item as NoteBoardItem).color || '#fef08a' }}
                >
                  {editingNoteId === item.id ? (
                    <textarea
                      autoFocus
                      value={item.text}
                      onChange={(e) => {
                        const val = e.target.value
                        updateItems((items) =>
                          items.map((it) => (it.id === item.id && it.type === 'note' ? { ...it, text: val } : it))
                        )
                      }}
                      onBlur={() => setEditingNoteId(null)}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="w-full h-full resize-none bg-transparent text-zinc-900 outline-none leading-relaxed"
                      style={{ fontSize: item.fontSize }}
                    />
                  ) : (
                    <div
                      className="w-full h-full whitespace-pre-wrap break-words text-zinc-900 leading-relaxed overflow-hidden"
                      style={{ fontSize: item.fontSize }}
                    >
                      {item.text}
                    </div>
                  )}
                </div>
              )}

              {/* Selection frame + handles */}
              {(isSelected || isCropping) && !item.locked && (
                <div
                  className={`pointer-events-none absolute inset-0 border-2 ${
                    isCropping ? 'border-emerald-400' : 'border-amber-400'
                  }`}
                >
                  {/* 4 corner handles with enlarged touch hit-targets */}
                  {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => {
                    const hitPos =
                      corner === 'nw'
                        ? '-top-4 -left-4 cursor-nwse-resize'
                        : corner === 'ne'
                          ? '-top-4 -right-4 cursor-nesw-resize'
                          : corner === 'sw'
                            ? '-bottom-4 -left-4 cursor-nesw-resize'
                            : '-bottom-4 -right-4 cursor-nwse-resize'
                    return (
                      <div
                        key={corner}
                        className={`pointer-events-auto absolute flex h-9 w-9 items-center justify-center ${hitPos}`}
                        onPointerDown={(e) => onHandlePointerDown(e, item, isCropping ? 'crop' : 'resize', corner)}
                      >
                        <div
                          className={`h-4 w-4 rounded-sm border border-zinc-950 shadow ${
                            isCropping ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                        />
                      </div>
                    )
                  })}

                  {/* Crop edge handles */}
                  {isCropping &&
                    (['n', 's', 'w', 'e'] as const).map((edge) => {
                      const pos =
                        edge === 'n'
                          ? '-top-2 left-1/2 -translate-x-1/2 h-3.5 w-10 cursor-ns-resize'
                          : edge === 's'
                            ? '-bottom-2 left-1/2 -translate-x-1/2 h-3.5 w-10 cursor-ns-resize'
                            : edge === 'w'
                              ? 'top-1/2 -left-2 -translate-y-1/2 w-3.5 h-10 cursor-ew-resize'
                              : 'top-1/2 -right-2 -translate-y-1/2 w-3.5 h-10 cursor-ew-resize'
                      return (
                        <div
                          key={edge}
                          className={`pointer-events-auto absolute rounded-full bg-emerald-400 border border-zinc-950 ${pos}`}
                          onPointerDown={(e) => onHandlePointerDown(e, item, 'crop', edge)}
                        />
                      )
                    })}

                  {/* Rotation handle (non-crop mode) with enlarged touch hit-target */}
                  {!isCropping && (
                    <>
                      <div className="pointer-events-none absolute -top-7 left-1/2 h-7 w-px -translate-x-1/2 bg-amber-400" />
                      <div
                        className="pointer-events-auto absolute -top-11 left-1/2 flex h-9 w-9 -translate-x-1/2 items-center justify-center cursor-grab active:cursor-grabbing"
                        title="拖动旋转（按住 Shift 15° 吸附）"
                        onPointerDown={(e) => onHandlePointerDown(e, item, 'rotate', 'rot')}
                      >
                        <div className="h-4 w-4 rounded-full border border-zinc-950 bg-amber-400 shadow" />
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Subtle label on hover */}
              {isSelected && item.type === 'image' && item.label && (
                <div className="pointer-events-none absolute -bottom-6 left-0 max-w-full truncate rounded bg-zinc-950/85 px-1.5 py-0.5 text-[10px] text-zinc-300">
                  {item.label}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Marquee selection box */}
      {marquee && (
        <div
          className="pointer-events-none absolute border border-amber-400/90 bg-amber-400/15"
          style={{
            left: Math.min(marquee.x1, marquee.x2),
            top: Math.min(marquee.y1, marquee.y2),
            width: Math.abs(marquee.x2 - marquee.x1),
            height: Math.abs(marquee.y2 - marquee.y1),
          }}
        />
      )}

      {/* Eyedropper Loupe (offset upward so fingers don't cover preview) */}
      {activeTool === 'eyedropper' && loupe && (
        <div
          className="pointer-events-none absolute z-40 flex items-center gap-2 rounded-full border border-zinc-600 bg-zinc-950/92 px-3 py-1.5 text-xs shadow-xl"
          style={{ left: Math.max(8, loupe.x - 42), top: Math.max(8, loupe.y - 72) }}
        >
          <span className="h-4 w-4 rounded-full border border-white/40" style={{ backgroundColor: loupe.hex }} />
          <span className="font-mono text-zinc-100">{loupe.hex}</span>
        </div>
      )}

      {/* OS File Drag-over indicator */}
      {dragOver && (
        <div className="pointer-events-none absolute inset-4 z-30 flex items-center justify-center rounded-2xl border-2 border-dashed border-amber-400 bg-amber-500/10 backdrop-blur-[1px]">
          <span className="rounded-xl bg-zinc-950/85 px-5 py-3 text-sm font-medium text-amber-300 shadow-lg">
            松开即可添加到当前参考板
          </span>
        </div>
      )}

      {/* Zoom badge */}
      <div className="pointer-events-none absolute bottom-20 right-3 md:bottom-3 z-10 rounded-full border border-zinc-700/70 bg-zinc-950/75 px-2.5 py-1 text-[11px] font-mono text-zinc-300 backdrop-blur-sm">
        {Math.round(activeBoard.camera.zoom * 100)}%
        {selectedIds.length > 0 && <span className="ml-2 text-amber-300">已选 {selectedIds.length}</span>}
      </div>
    </div>
  )
}
