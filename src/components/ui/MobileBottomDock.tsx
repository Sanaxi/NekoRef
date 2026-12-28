import React, { useRef, useState } from 'react'
import {
  EyeOff,
  HardDrive,
  ImagePlus,
  LayoutGrid,
  Library,
  MoreHorizontal,
  Pipette,
  Scan,
  StickyNote,
} from 'lucide-react'
import { useBoard } from '../../store/boardStore'
import type { BoardBgMode } from '../../types/board'

interface MobileBottomDockProps {
  onOpenLibrary: () => void
  onOpenOffline: () => void
  onEnterMinimalMode: () => void
}

const BG_OPTIONS: { id: BoardBgMode; label: string; color: string }[] = [
  { id: 'charcoal', label: '深炭', color: '#151519' },
  { id: 'midgray', label: '中灰', color: '#77777d' },
  { id: 'light', label: '浅灰', color: '#e4e4e7' },
  { id: 'transparent', label: '棋盘', color: '#2a2a32' },
]

export const MobileBottomDock: React.FC<MobileBottomDockProps> = ({
  onOpenLibrary,
  onOpenOffline,
  onEnterMinimalMode,
}) => {
  const {
    activeBoard,
    activeTool,
    setActiveTool,
    addLocalFiles,
    addNote,
    packGrid,
    fitAll,
    setBgMode,
  } = useBoard()

  const [moreOpen, setMoreOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const itemClass =
    'flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium text-zinc-300 active:bg-zinc-800 transition-colors cursor-pointer'

  return (
    <div className="md:hidden fixed bottom-0 left-0 right-0 z-20 px-3 pb-2 safe-bottom pointer-events-none">
      {moreOpen && (
        <>
          <div className="fixed inset-0 z-10 pointer-events-auto" onClick={() => setMoreOpen(false)} />
          <div className="pointer-events-auto relative z-20 mb-2 rounded-2xl border border-zinc-700/80 bg-zinc-900/96 p-2 shadow-2xl backdrop-blur-md">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                className="flex items-center gap-2 rounded-xl bg-zinc-800/80 px-3 py-2.5 text-xs text-zinc-200 active:bg-zinc-700 cursor-pointer"
                onClick={() => {
                  packGrid()
                  setMoreOpen(false)
                }}
              >
                <LayoutGrid className="h-4 w-4 text-amber-400" />
                自动整齐排布
              </button>
              <button
                className="flex items-center gap-2 rounded-xl bg-zinc-800/80 px-3 py-2.5 text-xs text-zinc-200 active:bg-zinc-700 cursor-pointer"
                onClick={() => {
                  fitAll()
                  setMoreOpen(false)
                }}
              >
                <Scan className="h-4 w-4 text-sky-400" />
                适应全部内容
              </button>
              <button
                className="flex items-center gap-2 rounded-xl bg-zinc-800/80 px-3 py-2.5 text-xs text-zinc-200 active:bg-zinc-700 cursor-pointer"
                onClick={() => {
                  onOpenOffline()
                  setMoreOpen(false)
                }}
              >
                <HardDrive className="h-4 w-4 text-emerald-400" />
                离线图库管理
              </button>
              <button
                className="flex items-center gap-2 rounded-xl bg-zinc-800/80 px-3 py-2.5 text-xs text-zinc-200 active:bg-zinc-700 cursor-pointer"
                onClick={() => {
                  onEnterMinimalMode()
                  setMoreOpen(false)
                }}
              >
                <EyeOff className="h-4 w-4 text-violet-400" />
                极简看图模式
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-zinc-800 px-2 pt-2">
              <span className="text-[11px] text-zinc-400">画布底色</span>
              <div className="flex gap-2">
                {BG_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] cursor-pointer ${
                      activeBoard.bgMode === opt.id
                        ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                        : 'border-zinc-700 text-zinc-400'
                    }`}
                    onClick={() => setBgMode(opt.id)}
                  >
                    <span className="h-2.5 w-2.5 rounded-full border border-white/25" style={{ backgroundColor: opt.color }} />
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      <nav className="pointer-events-auto flex h-14 items-center gap-1 rounded-2xl border border-zinc-700/80 bg-zinc-950/92 px-1.5 shadow-2xl shadow-black/70 backdrop-blur-md">
        <button className={itemClass} onClick={onOpenLibrary}>
          <Library className="h-5 w-5 text-amber-300" />
          <span>素材库</span>
        </button>

        <button className={itemClass} onClick={() => fileRef.current?.click()}>
          <ImagePlus className="h-5 w-5 text-sky-300" />
          <span>相册添图</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) void addLocalFiles(e.target.files)
            e.target.value = ''
          }}
        />

        <button className={itemClass} onClick={() => addNote()}>
          <StickyNote className="h-5 w-5 text-emerald-300" />
          <span>便签</span>
        </button>

        <button
          className={`${itemClass} ${activeTool === 'eyedropper' ? 'bg-sky-500/20 text-sky-300' : ''}`}
          onClick={() => setActiveTool(activeTool === 'eyedropper' ? 'select' : 'eyedropper')}
        >
          <Pipette className="h-5 w-5" />
          <span>吸色</span>
        </button>

        <button
          className={`${itemClass} ${moreOpen ? 'bg-zinc-800 text-amber-300' : ''}`}
          onClick={() => setMoreOpen((v) => !v)}
        >
          <MoreHorizontal className="h-5 w-5" />
          <span>画布</span>
        </button>
      </nav>
    </div>
  )
}
