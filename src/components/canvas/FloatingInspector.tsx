import React from 'react'
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Contrast,
  Copy,
  Crop,
  FlipHorizontal2,
  FlipVertical2,
  Grid3X3,
  Layers,
  Lock,
  Palette,
  RotateCcw,
  RotateCw,
  Trash2,
  Unlock,
  AlignHorizontalJustifyStart,
  Equal,
} from 'lucide-react'
import { useBoard } from '../../store/boardStore'
import type { GridMode, ImageBoardItem } from '../../types/board'
import { extractPaletteFromImage } from '../../lib/colorTools'

const GRID_MODES: { value: GridMode; label: string }[] = [
  { value: 'none', label: '无网格' },
  { value: 'thirds', label: '三分法' },
  { value: 'grid4', label: '4×4' },
  { value: 'grid8', label: '8×8' },
  { value: 'diagonal', label: '对角线' },
]

export const FloatingInspector: React.FC = () => {
  const {
    activeBoard,
    selectedIds,
    cropItemId,
    setCropItemId,
    updateItems,
    deleteSelected,
    duplicateSelected,
    bringLayer,
    alignRow,
    normalizeHeight,
    togglePoseDepthForItem,
    addSwatches,
    notify,
    getBoardDisplayItemUrl,
  } = useBoard()

  if (selectedIds.length === 0) return null

  const selectedItems = activeBoard.items.filter((i) => selectedIds.includes(i.id))
  if (selectedItems.length === 0) return null

  const single = selectedItems.length === 1 ? selectedItems[0] : null
  const singleImage = single && single.type === 'image' ? (single as ImageBoardItem) : null
  const hasImage = selectedItems.some((i) => i.type === 'image')
  const allLocked = selectedItems.every((i) => i.locked)

  const patchSelected = (fn: (item: typeof selectedItems[number]) => typeof selectedItems[number]) => {
    const idSet = new Set(selectedIds)
    updateItems((items) => items.map((it) => (idSet.has(it.id) ? fn(it) : it)), true)
  }

  const cycleGrid = () => {
    if (!singleImage) return
    const idx = GRID_MODES.findIndex((g) => g.value === singleImage.gridMode)
    const next = GRID_MODES[(idx + 1) % GRID_MODES.length]
    patchSelected((it) => (it.type === 'image' ? { ...it, gridMode: next.value } : it))
    notify(`辅助线：${next.label}`, 'info')
  }

  const handleExtractPalette = async () => {
    if (!singleImage) return
    if (singleImage.palette && singleImage.palette.length > 0) {
      addSwatches(singleImage.palette)
      notify(`已载入官方色卡（${singleImage.palette.length} 色）`, 'success')
      return
    }
    try {
      const url = getBoardDisplayItemUrl(singleImage)
      const colors = await extractPaletteFromImage(url, 5)
      if (colors.length === 0) throw new Error('未提取到有效颜色')
      addSwatches(colors)
      patchSelected((it) => (it.type === 'image' ? { ...it, palette: colors } : it))
      notify(`已提取 ${colors.length} 色主色调到色卡`, 'success')
    } catch {
      notify('外链图片受跨域限制无法提取色卡', 'error')
    }
  }

  const btnClass =
    'flex h-10 min-w-10 md:h-8 md:min-w-8 items-center justify-center gap-1 rounded-xl md:rounded-lg px-2.5 md:px-2 text-xs text-zinc-200 hover:bg-zinc-700/80 active:bg-zinc-600 transition-colors cursor-pointer shrink-0'

  return (
    <div className="absolute bottom-3 md:bottom-4 left-1/2 z-20 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-2xl border border-zinc-700/80 bg-zinc-900/94 px-2 py-1.5 shadow-2xl shadow-black/60 backdrop-blur-md safe-bottom slim-scroll">
      {hasImage && (
        <>
          <button
            className={`${btnClass} ${singleImage?.flipH ? 'bg-amber-500/25 text-amber-300' : ''}`}
            title="水平镜像翻转 (H)"
            onClick={() => patchSelected((it) => (it.type === 'image' ? { ...it, flipH: !it.flipH } : it))}
          >
            <FlipHorizontal2 className="h-4 w-4" />
            <span className="hidden sm:inline">翻转</span>
          </button>

          <button
            className={`${btnClass} ${singleImage?.flipV ? 'bg-amber-500/25 text-amber-300' : ''}`}
            title="垂直翻转 (V)"
            onClick={() => patchSelected((it) => (it.type === 'image' ? { ...it, flipV: !it.flipV } : it))}
          >
            <FlipVertical2 className="h-4 w-4" />
          </button>

          <button
            className={`${btnClass} ${singleImage?.grayscale ? 'bg-amber-500/25 text-amber-300' : ''}`}
            title="灰度去色看明暗 (G)"
            onClick={() => patchSelected((it) => (it.type === 'image' ? { ...it, grayscale: !it.grayscale } : it))}
          >
            <Contrast className="h-4 w-4" />
            <span className="hidden sm:inline">灰度</span>
          </button>
        </>
      )}

      {singleImage && (
        <>
          <button
            className={`${btnClass} ${singleImage.gridMode !== 'none' ? 'bg-sky-500/25 text-sky-300' : ''}`}
            title="切换构图辅助网格"
            onClick={cycleGrid}
          >
            <Grid3X3 className="h-4 w-4" />
            <span className="hidden sm:inline">
              {GRID_MODES.find((g) => g.value === singleImage.gridMode)?.label || '网格'}
            </span>
          </button>

          <button
            className={`${btnClass} ${cropItemId === singleImage.id ? 'bg-emerald-500/25 text-emerald-300' : ''}`}
            title="无损裁剪 (双击图片也可切换)"
            onClick={() => setCropItemId(cropItemId === singleImage.id ? null : singleImage.id)}
          >
            <Crop className="h-4 w-4" />
            <span className="hidden sm:inline">{cropItemId === singleImage.id ? '完成裁剪' : '裁剪'}</span>
          </button>

          {(singleImage.crop.x > 0 || singleImage.crop.y > 0 || singleImage.crop.w < 1 || singleImage.crop.h < 1) && (
            <button
              className={btnClass}
              title="还原裁剪"
              onClick={() =>
                patchSelected((it) =>
                  it.type === 'image' ? { ...it, crop: { x: 0, y: 0, w: 1, h: 1 } } : it
                )
              }
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}

          <button className={btnClass} title="向左旋转 15°" onClick={() => patchSelected((it) => ({ ...it, rotation: Math.round((it.rotation - 15) * 10) / 10 }))}>
            <RotateCcw className="h-4 w-4" />
            <span className="md:hidden">-15°</span>
          </button>
          <button className={btnClass} title="向右旋转 15°" onClick={() => patchSelected((it) => ({ ...it, rotation: Math.round((it.rotation + 15) * 10) / 10 }))}>
            <RotateCw className="h-4 w-4" />
            <span className="md:hidden">+15°</span>
          </button>

          <button className={btnClass} title="提取 5 色色卡" onClick={handleExtractPalette}>
            <Palette className="h-4 w-4" />
            <span className="hidden md:inline">色卡</span>
          </button>

          {singleImage.poseMeta && (
            <button
              className={`${btnClass} ${singleImage.poseMeta.useDepth ? 'bg-violet-500/30 text-violet-200' : ''}`}
              title="切换姿势白模 / Depth 深度图"
              onClick={() => togglePoseDepthForItem(singleImage.id)}
            >
              <Layers className="h-4 w-4" />
              <span>{singleImage.poseMeta.useDepth ? '深度图' : '白模'}</span>
            </button>
          )}

          <div className="mx-1 hidden sm:flex items-center gap-1.5 border-l border-zinc-700 pl-2">
            <span className="text-[10px] text-zinc-400">透明</span>
            <input
              type="range"
              min={0.15}
              max={1}
              step={0.05}
              value={singleImage.opacity}
              onChange={(e) => {
                const v = Number(e.target.value)
                updateItems((items) =>
                  items.map((it) => (it.id === singleImage.id && it.type === 'image' ? { ...it, opacity: v } : it))
                )
              }}
              className="w-16 accent-amber-400 cursor-pointer"
            />
          </div>
        </>
      )}

      {single && single.type === 'note' && (
        <div className="flex items-center gap-1 px-1">
          {['#fef08a', '#bbf7d0', '#bae6fd', '#fecdd3', '#e4e4e7'].map((col) => (
            <button
              key={col}
              className={`h-5 w-5 rounded-full border cursor-pointer ${
                single.color === col ? 'border-white scale-110' : 'border-black/40'
              }`}
              style={{ backgroundColor: col }}
              title="切换便签颜色"
              onClick={() => patchSelected((it) => (it.type === 'note' ? { ...it, color: col } : it))}
            />
          ))}
        </div>
      )}

      {selectedItems.length >= 2 && (
        <>
          <div className="mx-1 h-5 w-px bg-zinc-700" />
          <button className={btnClass} title="横向对齐" onClick={alignRow}>
            <AlignHorizontalJustifyStart className="h-4 w-4" />
            <span className="hidden sm:inline">对齐</span>
          </button>
          <button className={btnClass} title="统一高度" onClick={normalizeHeight}>
            <Equal className="h-4 w-4" />
            <span className="hidden sm:inline">等高</span>
          </button>
        </>
      )}

      <div className="mx-1 h-5 w-px bg-zinc-700" />

      <button className={btnClass} title="置于顶层" onClick={() => bringLayer('front')}>
        <ArrowUpToLine className="h-4 w-4" />
      </button>
      <button className={btnClass} title="置于底层" onClick={() => bringLayer('back')}>
        <ArrowDownToLine className="h-4 w-4" />
      </button>
      <button
        className={`${btnClass} ${allLocked ? 'text-amber-300' : ''}`}
        title={allLocked ? '解锁' : '锁定位置'}
        onClick={() => patchSelected((it) => ({ ...it, locked: !allLocked }))}
      >
        {allLocked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
      </button>
      <button className={btnClass} title="复制 (Ctrl+D)" onClick={duplicateSelected}>
        <Copy className="h-4 w-4" />
      </button>
      <button className={`${btnClass} text-rose-400 hover:bg-rose-500/20`} title="删除 (Delete)" onClick={deleteSelected}>
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  )
}
