import type { BoardDocument, CanvasItem, ImageBoardItem } from '../types/board'

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export function createEmptyBoard(name = '未命名参考板'): BoardDocument {
  const now = Date.now()
  return {
    id: createId('board'),
    name,
    createdAt: now,
    updatedAt: now,
    bgMode: 'charcoal',
    globalGrayscale: false,
    camera: { x: 0, y: 0, zoom: 1 },
    items: [],
    swatches: [],
  }
}

export function getItemBounds(item: CanvasItem): { x1: number; y1: number; x2: number; y2: number } {
  const cropW = item.type === 'image' ? item.width * item.crop.w : item.width
  const cropH = item.type === 'image' ? item.height * item.crop.h : item.height
  const w = Math.max(20, cropW)
  const h = Math.max(20, cropH)
  if (!item.rotation) {
    return { x1: item.x, y1: item.y, x2: item.x + w, y2: item.y + h }
  }
  const cx = item.x + w / 2
  const cy = item.y + h / 2
  const rad = (item.rotation * Math.PI) / 180
  const cos = Math.abs(Math.cos(rad))
  const sin = Math.abs(Math.sin(rad))
  const bw = w * cos + h * sin
  const bh = w * sin + h * cos
  return { x1: cx - bw / 2, y1: cy - bh / 2, x2: cx + bw / 2, y2: cy + bh / 2 }
}

export function computeFitCamera(
  items: CanvasItem[],
  viewportW: number,
  viewportH: number,
  padding = 64
): { x: number; y: number; zoom: number } {
  if (items.length === 0 || viewportW <= 0 || viewportH <= 0) {
    return { x: viewportW / 2, y: viewportH / 2, zoom: 1 }
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const item of items) {
    const b = getItemBounds(item)
    if (b.x1 < minX) minX = b.x1
    if (b.y1 < minY) minY = b.y1
    if (b.x2 > maxX) maxX = b.x2
    if (b.y2 > maxY) maxY = b.y2
  }
  const worldW = Math.max(100, maxX - minX)
  const worldH = Math.max(100, maxY - minY)
  const scaleX = (viewportW - padding * 2) / worldW
  const scaleY = (viewportH - padding * 2) / worldH
  const zoom = Math.max(0.08, Math.min(2.5, Math.min(scaleX, scaleY)))
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  return {
    x: viewportW / 2 - cx * zoom,
    y: viewportH / 2 - cy * zoom,
    zoom,
  }
}

export function packItemsGrid(items: CanvasItem[], gap = 24): CanvasItem[] {
  if (items.length === 0) return items
  const sorted = [...items].sort((a, b) => a.zIndex - b.zIndex)
  const targetH = 380

  const normalized = sorted.map((item) => {
    if (item.locked) return { item, w: item.width, h: item.height }
    if (item.type === 'image') {
      const ratio = item.naturalWidth > 0 && item.naturalHeight > 0 ? item.naturalWidth / item.naturalHeight : item.width / item.height
      const cropAspect = ratio * (item.crop.w / Math.max(0.01, item.crop.h))
      const displayH = targetH
      const displayW = Math.max(140, Math.min(720, Math.round(displayH * cropAspect)))
      return {
        item: {
          ...item,
          rotation: 0,
          width: Math.round(displayW / Math.max(0.05, item.crop.w)),
          height: Math.round(displayH / Math.max(0.05, item.crop.h)),
        } as ImageBoardItem,
        w: displayW,
        h: displayH,
      }
    }
    return { item: { ...item, rotation: 0 }, w: item.width, h: item.height }
  })

  const totalArea = normalized.reduce((sum, entry) => sum + (entry.w + gap) * (entry.h + gap), 0)
  const targetRowWidth = Math.max(900, Math.sqrt(totalArea * 1.45))

  let curX = 0
  let curY = 0
  let rowH = 0
  const result: CanvasItem[] = []

  for (const entry of normalized) {
    if (entry.item.locked) {
      result.push(entry.item)
      continue
    }
    if (curX > 0 && curX + entry.w > targetRowWidth) {
      curX = 0
      curY += rowH + gap
      rowH = 0
    }
    result.push({
      ...entry.item,
      x: Math.round(curX),
      y: Math.round(curY),
    })
    curX += entry.w + gap
    rowH = Math.max(rowH, entry.h)
  }

  return result
}

export async function exportBoardToPng(board: BoardDocument): Promise<void> {
  if (board.items.length === 0) throw new Error('画板为空，没有可导出的内容')
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const item of board.items) {
    const b = getItemBounds(item)
    minX = Math.min(minX, b.x1)
    minY = Math.min(minY, b.y1)
    maxX = Math.max(maxX, b.x2)
    maxY = Math.max(maxY, b.y2)
  }
  const pad = 40
  const rawW = maxX - minX + pad * 2
  const rawH = maxY - minY + pad * 2
  const maxCanvas = 4096
  const scale = Math.min(1.5, maxCanvas / Math.max(rawW, rawH))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(100, Math.round(rawW * scale))
  canvas.height = Math.max(100, Math.round(rawH * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建导出画布')

  if (board.bgMode !== 'transparent') {
    ctx.fillStyle = board.bgMode === 'light' ? '#e4e4e7' : board.bgMode === 'midgray' ? '#77777d' : '#151519'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }

  const ordered = [...board.items].sort((a, b) => a.zIndex - b.zIndex)
  for (const item of ordered) {
    const drawW = item.type === 'image' ? item.width * item.crop.w : item.width
    const drawH = item.type === 'image' ? item.height * item.crop.h : item.height
    const cx = (item.x - minX + pad + drawW / 2) * scale
    const cy = (item.y - minY + pad + drawH / 2) * scale

    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate((item.rotation * Math.PI) / 180)

    if (item.type === 'image') {
      ctx.globalAlpha = item.opacity
      if (item.flipH || item.flipV) {
        ctx.scale(item.flipH ? -1 : 1, item.flipV ? -1 : 1)
      }
      if (board.globalGrayscale || item.grayscale) {
        ctx.filter = 'grayscale(100%)'
      }
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image()
          if (!item.src.startsWith('data:') && !item.src.startsWith('blob:')) {
            el.crossOrigin = 'anonymous'
          }
          el.onload = () => resolve(el)
          el.onerror = () => reject(new Error('load fail'))
          el.src = item.src
        })
        const sx = item.crop.x * img.naturalWidth
        const sy = item.crop.y * img.naturalHeight
        const sw = item.crop.w * img.naturalWidth
        const sh = item.crop.h * img.naturalHeight
        ctx.drawImage(img, sx, sy, sw, sh, (-drawW * scale) / 2, (-drawH * scale) / 2, drawW * scale, drawH * scale)
      } catch {
        ctx.fillStyle = '#27272a'
        ctx.fillRect((-drawW * scale) / 2, (-drawH * scale) / 2, drawW * scale, drawH * scale)
      }
    } else {
      ctx.fillStyle = item.color || '#fef08a'
      ctx.fillRect((-drawW * scale) / 2, (-drawH * scale) / 2, drawW * scale, drawH * scale)
      ctx.fillStyle = '#18181b'
      ctx.font = `${Math.max(12, Math.round(item.fontSize * scale))}px "Microsoft YaHei", sans-serif`
      ctx.textBaseline = 'top'
      const lines = (item.text || '').split('\n')
      let ly = (-drawH * scale) / 2 + 14 * scale
      for (const line of lines) {
        ctx.fillText(line, (-drawW * scale) / 2 + 14 * scale, ly, drawW * scale - 28 * scale)
        ly += item.fontSize * 1.45 * scale
      }
    }
    ctx.restore()
  }

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('导出 PNG 失败')
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${board.name.replace(/[\\/:*?"<>|]/g, '_') || 'nekoref'}.png`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
