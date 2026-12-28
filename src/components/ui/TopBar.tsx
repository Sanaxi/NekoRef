import React, { useRef, useState } from 'react'
import {
  ChevronDown,
  Contrast,
  Download,
  EyeOff,
  FolderPlus,
  Hand,
  HardDrive,
  HelpCircle,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer2,
  PanelLeft,
  Pin,
  Pipette,
  Plus,
  Redo2,
  Scan,
  Settings,
  Square,
  StickyNote,
  Trash2,
  Undo2,
  Upload,
  X,
  Copy,
  Edit3,
} from 'lucide-react'
import { useBoard } from '../../store/boardStore'
import type { BoardBgMode } from '../../types/board'
import { exportBoardToPng } from '../../lib/boardHelpers'

interface TopBarProps {
  libraryOpen: boolean
  onToggleLibrary: () => void
  onOpenSettings: () => void
  onOpenOffline: () => void
  onOpenShortcuts: () => void
  onEnterMinimalMode: () => void
  alwaysOnTop: boolean
  onToggleAlwaysOnTop: () => void
  windowOpacity: number
  onChangeWindowOpacity: (val: number) => void
  isMaximized: boolean
}

const BG_OPTIONS: { id: BoardBgMode; label: string; swatch: string }[] = [
  { id: 'charcoal', label: '深炭黑', swatch: '#151519' },
  { id: 'midgray', label: '50% 中灰', swatch: '#77777d' },
  { id: 'light', label: '浅灰', swatch: '#e4e4e7' },
  { id: 'transparent', label: '透明棋盘', swatch: 'linear-gradient(45deg,#2a2a32 50%,#1f1f24 50%)' },
]

export const TopBar: React.FC<TopBarProps> = ({
  libraryOpen,
  onToggleLibrary,
  onOpenSettings,
  onOpenOffline,
  onOpenShortcuts,
  onEnterMinimalMode,
  alwaysOnTop,
  onToggleAlwaysOnTop,
  windowOpacity,
  onChangeWindowOpacity,
  isMaximized,
}) => {
  const {
    boards,
    activeBoard,
    activeTool,
    setActiveTool,
    addNote,
    packGrid,
    fitAll,
    resetZoom,
    undo,
    redo,
    canUndo,
    canRedo,
    setBgMode,
    toggleGlobalGrayscale,
    createBoard,
    switchBoard,
    renameBoard,
    duplicateBoard,
    deleteBoard,
    exportBoardJson,
    importBoardJson,
    notify,
  } = useBoard()

  const [menuOpen, setMenuOpen] = useState(false)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameText, setRenameText] = useState('')
  const jsonInputRef = useRef<HTMLInputElement>(null)
  const isElectron = Boolean(window.refBridge?.isElectron)

  const handleExportJson = () => {
    const json = exportBoardJson()
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${activeBoard.name.replace(/[\\/:*?"<>|]/g, '_') || 'nekoref'}.refboard.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
    notify('已导出画板文件 (.refboard.json)', 'success')
    setMenuOpen(false)
  }

  const handleExportPng = async () => {
    try {
      await exportBoardToPng(activeBoard)
      notify('已导出画板 PNG 图片', 'success')
    } catch (err) {
      notify(err instanceof Error ? err.message : '导出 PNG 失败', 'error')
    }
    setMenuOpen(false)
  }

  const btn =
    'electron-no-drag flex h-7 min-w-7 items-center justify-center gap-1 rounded-md px-1.5 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 active:bg-zinc-700 transition-colors cursor-pointer shrink-0 disabled:opacity-35 disabled:pointer-events-none'

  return (
    <header className="electron-drag relative z-30 flex h-11 shrink-0 items-center justify-between gap-2 border-b border-zinc-800/90 bg-zinc-950/95 px-2 backdrop-blur-md safe-top">
      {/* Left: Brand badge + Library toggle + Board Switcher */}
      <div className="electron-no-drag flex items-center gap-1.5 min-w-0">
        <div className="flex items-center gap-1.5 pr-0.5 select-none shrink-0">
          <img src="/icon-192.png" alt="NekoRef" className="h-[22px] w-[22px] rounded-md object-cover shadow-sm" />
          <span className="hidden xl:inline text-xs font-semibold tracking-tight text-zinc-200">NekoRef</span>
        </div>

        <button
          className={`${btn} hidden md:flex ${libraryOpen ? 'bg-amber-500/20 text-amber-300' : ''}`}
          title="展开/收起素材库 (L)"
          onClick={onToggleLibrary}
        >
          <PanelLeft className="h-4 w-4" />
          <span className="hidden lg:inline">素材库</span>
        </button>

        <div className="relative">
          <button
            className="flex h-7 max-w-[140px] sm:max-w-[190px] items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-xs text-zinc-200 hover:border-zinc-700 cursor-pointer"
            onClick={() => setMenuOpen((o) => !o)}
          >
            <span className="truncate">{activeBoard.name}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          </button>

          {menuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
              <div className="absolute left-0 top-9 z-50 w-64 rounded-xl border border-zinc-700/80 bg-zinc-900 p-1.5 shadow-2xl">
                <div className="max-h-56 overflow-y-auto slim-scroll">
                  {boards.map((b) => (
                    <div
                      key={b.id}
                      className={`group flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs ${
                        b.id === activeBoard.id ? 'bg-amber-500/15 text-amber-200' : 'text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      {renamingId === b.id ? (
                        <input
                          autoFocus
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          onBlur={() => {
                            renameBoard(b.id, renameText)
                            setRenamingId(null)
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              renameBoard(b.id, renameText)
                              setRenamingId(null)
                            }
                            if (e.key === 'Escape') setRenamingId(null)
                          }}
                          className="w-full rounded bg-zinc-950 px-1.5 py-0.5 text-xs text-zinc-100 outline-none"
                        />
                      ) : (
                        <>
                          <button
                            className="flex-1 truncate text-left cursor-pointer"
                            onClick={() => {
                              switchBoard(b.id)
                              setMenuOpen(false)
                            }}
                          >
                            {b.name}
                            <span className="ml-1.5 text-[10px] text-zinc-500">{b.items.length}项</span>
                          </button>
                          <button
                            className="hidden p-0.5 text-zinc-400 hover:text-zinc-100 group-hover:block cursor-pointer"
                            title="重命名"
                            onClick={() => {
                              setRenamingId(b.id)
                              setRenameText(b.name)
                            }}
                          >
                            <Edit3 className="h-3 w-3" />
                          </button>
                          <button
                            className="hidden p-0.5 text-zinc-400 hover:text-zinc-100 group-hover:block cursor-pointer"
                            title="复制"
                            onClick={() => duplicateBoard(b.id)}
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          {boards.length > 1 && (
                            <button
                              className="hidden p-0.5 text-zinc-400 hover:text-rose-400 group-hover:block cursor-pointer"
                              title="删除"
                              onClick={() => deleteBoard(b.id)}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                </div>

                <div className="my-1.5 border-t border-zinc-800" />
                <button
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                  onClick={() => {
                    createBoard()
                    setMenuOpen(false)
                  }}
                >
                  <FolderPlus className="h-3.5 w-3.5 text-amber-400" />
                  新建参考板
                </button>
                <button
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                  onClick={() => jsonInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5 text-sky-400" />
                  导入 .refboard.json
                </button>
                <button
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                  onClick={handleExportJson}
                >
                  <Download className="h-3.5 w-3.5 text-emerald-400" />
                  导出画板 JSON
                </button>
                <button
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                  onClick={() => void handleExportPng()}
                >
                  <Download className="h-3.5 w-3.5 text-violet-400" />
                  导出拼图 PNG
                </button>
              </div>
            </>
          )}
          <input
            ref={jsonInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) {
                file.text().then((txt) => importBoardJson(txt))
                setMenuOpen(false)
              }
              e.target.value = ''
            }}
          />
        </div>
      </div>

      {/* Center: Canvas tools (desktop/tablet; mobile uses BottomDock) */}
      <div className="electron-no-drag hidden md:flex items-center gap-0.5 overflow-x-auto">
        <button
          className={`${btn} ${activeTool === 'select' ? 'bg-zinc-800 text-amber-300' : ''}`}
          title="选择工具"
          onClick={() => setActiveTool('select')}
        >
          <MousePointer2 className="h-3.5 w-3.5" />
        </button>
        <button
          className={`${btn} ${activeTool === 'pan' ? 'bg-zinc-800 text-amber-300' : ''}`}
          title="抓手平移（按住空格也可平移）"
          onClick={() => setActiveTool('pan')}
        >
          <Hand className="h-3.5 w-3.5" />
        </button>
        <button
          className={`${btn} ${activeTool === 'eyedropper' ? 'bg-sky-500/25 text-sky-300' : ''}`}
          title="吸管取色 (I)"
          onClick={() => setActiveTool(activeTool === 'eyedropper' ? 'select' : 'eyedropper')}
        >
          <Pipette className="h-3.5 w-3.5" />
        </button>
        <button className={btn} title="添加笔记便签 (N)" onClick={() => addNote()}>
          <StickyNote className="h-3.5 w-3.5" />
        </button>

        <div className="mx-1 hidden h-4 w-px bg-zinc-800 sm:block" />

        <button
          className={`${btn} ${activeBoard.globalGrayscale ? 'bg-amber-500/25 text-amber-300' : ''}`}
          title="全局灰度去色看明暗 (Alt+G)"
          onClick={toggleGlobalGrayscale}
        >
          <Contrast className="h-3.5 w-3.5" />
        </button>
        <button className={btn} title="自动整齐排布 (Ctrl+P)" onClick={packGrid}>
          <LayoutGrid className="h-3.5 w-3.5" />
        </button>
        <button className={btn} title="适应全部内容 (F)" onClick={fitAll}>
          <Scan className="h-3.5 w-3.5" />
        </button>
        <button className={`${btn} hidden sm:flex font-mono text-[10px]`} title="重置缩放到 100%" onClick={resetZoom}>
          1:1
        </button>

        <div className="mx-1 hidden h-4 w-px bg-zinc-800 md:block" />

        <button className={`${btn} hidden sm:flex`} title="撤销 (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button className={`${btn} hidden sm:flex`} title="重做 (Ctrl+Y)" disabled={!canRedo} onClick={redo}>
          <Redo2 className="h-3.5 w-3.5" />
        </button>

        <div className="mx-1 hidden h-4 w-px bg-zinc-800 lg:block" />

        <div className="hidden lg:flex items-center gap-1 px-1">
          {BG_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              className={`h-4 w-4 rounded-full border cursor-pointer ${
                activeBoard.bgMode === opt.id ? 'border-amber-400 scale-110' : 'border-zinc-600'
              }`}
              style={{ background: opt.swatch }}
              title={`画布底色：${opt.label}`}
              onClick={() => setBgMode(opt.id)}
            />
          ))}
        </div>
      </div>

      {/* Right: Desktop window controls + settings */}
      <div className="electron-no-drag flex items-center gap-1">
        {isElectron && (
          <>
            <button
              className={`${btn} ${alwaysOnTop ? 'bg-amber-500/25 text-amber-300' : ''}`}
              title={alwaysOnTop ? '取消窗口置顶' : '窗口置顶（画画参考必备）'}
              onClick={onToggleAlwaysOnTop}
            >
              <Pin className={`h-3.5 w-3.5 ${alwaysOnTop ? 'fill-amber-300/30' : ''}`} />
            </button>

            <div className="hidden md:flex items-center gap-1 rounded-md bg-zinc-900 px-1.5 py-0.5" title="窗口不透明度">
              <span className="text-[10px] text-zinc-500">{Math.round(windowOpacity * 100)}%</span>
              <input
                type="range"
                min={0.25}
                max={1}
                step={0.05}
                value={windowOpacity}
                onChange={(e) => onChangeWindowOpacity(Number(e.target.value))}
                className="w-12 accent-amber-400 cursor-pointer"
              />
            </div>
          </>
        )}

        <button className={`${btn} md:hidden`} title="撤销" disabled={!canUndo} onClick={undo}>
          <Undo2 className="h-4 w-4" />
        </button>
        <button className={`${btn} md:hidden`} title="重做" disabled={!canRedo} onClick={redo}>
          <Redo2 className="h-4 w-4" />
        </button>
        <button
          className={`${btn} md:hidden ${activeBoard.globalGrayscale ? 'bg-amber-500/25 text-amber-300' : ''}`}
          title="全局灰度"
          onClick={toggleGlobalGrayscale}
        >
          <Contrast className="h-4 w-4" />
        </button>

        <button className={btn} title="本机离线图库管理" onClick={onOpenOffline}>
          <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
        </button>

        <button className={`${btn} hidden md:flex`} title="PureRef 极简悬浮模式 (Tab)" onClick={onEnterMinimalMode}>
          <EyeOff className="h-3.5 w-3.5" />
        </button>

        <button className={btn} title="设置与局域网扫码" onClick={onOpenSettings}>
          <Settings className="h-3.5 w-3.5" />
        </button>

        <button className={`${btn} hidden sm:flex`} title="快捷键说明 (?)" onClick={onOpenShortcuts}>
          <HelpCircle className="h-3.5 w-3.5" />
        </button>

        {isElectron && (
          <div className="ml-1 flex items-center border-l border-zinc-800 pl-1">
            <button className={btn} title="最小化" onClick={() => void window.refBridge?.minimize()}>
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              className={btn}
              title={isMaximized ? '还原' : '最大化'}
              onClick={() => void window.refBridge?.maximize()}
            >
              {isMaximized ? <Minimize2 className="h-3 w-3" /> : <Square className="h-3 w-3" />}
            </button>
            <button
              className={`${btn} hover:bg-rose-600 hover:text-white`}
              title="关闭"
              onClick={() => void window.refBridge?.close()}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  )
}
