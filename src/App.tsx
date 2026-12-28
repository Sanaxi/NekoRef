import React, { useEffect, useState } from 'react'
import { Eye, Pin } from 'lucide-react'
import { BoardProvider, useBoard } from './store/boardStore'
import { TopBar } from './components/ui/TopBar'
import { LibraryDrawer } from './components/library/LibraryDrawer'
import { InfiniteCanvas } from './components/canvas/InfiniteCanvas'
import { FloatingInspector } from './components/canvas/FloatingInspector'
import { SwatchBar } from './components/canvas/SwatchBar'
import { SettingsModal } from './components/ui/SettingsModal'
import { ShortcutsModal } from './components/ui/ShortcutsModal'
import { OfflineLibraryModal } from './components/ui/OfflineLibraryModal'
import { MobileBottomDock } from './components/ui/MobileBottomDock'
import { initNativeAndroid } from './lib/nativeInit'

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable
}

const Workspace: React.FC = () => {
  const {
    ready,
    selectedIds,
    setSelectedIds,
    activeTool,
    setActiveTool,
    setCropItemId,
    updateItems,
    addLocalFiles,
    addNote,
    deleteSelected,
    duplicateSelected,
    packGrid,
    fitAll,
    toggleGlobalGrayscale,
    undo,
    redo,
    toasts,
    notify,
  } = useBoard()

  const [libraryOpen, setLibraryOpen] = useState(() => window.innerWidth >= 768)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [offlineOpen, setOfflineOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [minimalMode, setMinimalMode] = useState(false)
  const [alwaysOnTop, setAlwaysOnTop] = useState(false)
  const [windowOpacity, setWindowOpacity] = useState(1)
  const [isMaximized, setIsMaximized] = useState(false)

  // Keep latest UI state in ref for Android hardware back button handler
  const backStateRef = React.useRef({
    settingsOpen,
    offlineOpen,
    shortcutsOpen,
    libraryOpen,
    minimalMode,
    activeTool,
    selectedCount: selectedIds.length,
  })
  backStateRef.current = {
    settingsOpen,
    offlineOpen,
    shortcutsOpen,
    libraryOpen,
    minimalMode,
    activeTool,
    selectedCount: selectedIds.length,
  }

  useEffect(() => {
    void initNativeAndroid(() => {
      const s = backStateRef.current
      if (s.offlineOpen) { setOfflineOpen(false); return true }
      if (s.settingsOpen) { setSettingsOpen(false); return true }
      if (s.shortcutsOpen) { setShortcutsOpen(false); return true }
      if (s.libraryOpen && window.innerWidth < 768) { setLibraryOpen(false); return true }
      if (s.minimalMode) { setMinimalMode(false); return true }
      if (s.activeTool !== 'select') { setActiveTool('select'); setCropItemId(null); return true }
      if (s.selectedCount > 0) { setSelectedIds([]); setCropItemId(null); return true }
      return false
    }, notify)
  }, [notify, setActiveTool, setCropItemId, setSelectedIds])

  useEffect(() => {
    const unsubMax = window.refBridge?.onWindowMaximized?.((val) => setIsMaximized(val))
    const unsubClick = window.refBridge?.onClickThroughChanged?.((val) => {
      if (!val) notify('已解除鼠标穿透模式', 'info')
    })
    return () => {
      unsubMax?.()
      unsubClick?.()
    }
  }, [notify])

  // Global clipboard paste for images
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isTypingTarget(e.target)) return
      const items = e.clipboardData?.items
      if (!items) return
      const files: File[] = []
      for (const it of Array.from(items)) {
        if (it.type.startsWith('image/')) {
          const f = it.getAsFile()
          if (f) files.push(f)
        }
      }
      if (files.length > 0) {
        e.preventDefault()
        void addLocalFiles(files)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [addLocalFiles])

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return

      const ctrl = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()

      if (e.key === 'Tab') {
        e.preventDefault()
        setMinimalMode((m) => !m)
        return
      }
      if (e.key === 'Escape') {
        setCropItemId(null)
        setActiveTool('select')
        setSettingsOpen(false)
        setOfflineOpen(false)
        setShortcutsOpen(false)
        return
      }
      if (ctrl && key === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
        return
      }
      if ((ctrl && key === 'y') || (ctrl && e.shiftKey && key === 'z')) {
        e.preventDefault()
        redo()
        return
      }
      if (ctrl && key === 'd') {
        e.preventDefault()
        duplicateSelected()
        return
      }
      if (ctrl && key === 'p') {
        e.preventDefault()
        packGrid()
        return
      }
      if (e.altKey && key === 'g') {
        e.preventDefault()
        toggleGlobalGrayscale()
        return
      }
      if (!ctrl && !e.altKey) {
        if (key === 'h' && selectedIds.length > 0) {
          const idSet = new Set(selectedIds)
          updateItems((items) => items.map((it) => (idSet.has(it.id) && it.type === 'image' ? { ...it, flipH: !it.flipH } : it)), true)
        } else if (key === 'v' && selectedIds.length > 0) {
          const idSet = new Set(selectedIds)
          updateItems((items) => items.map((it) => (idSet.has(it.id) && it.type === 'image' ? { ...it, flipV: !it.flipV } : it)), true)
        } else if (key === 'g' && selectedIds.length > 0) {
          const idSet = new Set(selectedIds)
          updateItems((items) => items.map((it) => (idSet.has(it.id) && it.type === 'image' ? { ...it, grayscale: !it.grayscale } : it)), true)
        } else if (key === 'i') {
          setActiveTool(activeTool === 'eyedropper' ? 'select' : 'eyedropper')
        } else if (key === 'n') {
          addNote()
        } else if (key === 'f') {
          fitAll()
        } else if (key === 'l') {
          setLibraryOpen((o) => !o)
        } else if (e.key === '?') {
          setShortcutsOpen((o) => !o)
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          deleteSelected()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    selectedIds,
    setSelectedIds,
    activeTool,
    setActiveTool,
    setCropItemId,
    updateItems,
    addNote,
    deleteSelected,
    duplicateSelected,
    packGrid,
    fitAll,
    toggleGlobalGrayscale,
    undo,
    redo,
  ])

  const handleToggleAlwaysOnTop = async () => {
    if (!window.refBridge) return
    const next = await window.refBridge.setAlwaysOnTop(!alwaysOnTop)
    setAlwaysOnTop(next)
    notify(next ? '已开启窗口置顶' : '已取消窗口置顶', 'info')
  }

  const handleChangeOpacity = async (val: number) => {
    setWindowOpacity(val)
    if (window.refBridge) {
      await window.refBridge.setOpacity(val)
    }
  }

  if (!ready) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#121215] text-sm text-zinc-400">
        正在初始化 NekoRef...
      </div>
    )
  }

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#121215]">
      {!minimalMode && (
        <TopBar
          libraryOpen={libraryOpen}
          onToggleLibrary={() => setLibraryOpen((o) => !o)}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenOffline={() => setOfflineOpen(true)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          onEnterMinimalMode={() => {
            setLibraryOpen(false)
            setMinimalMode(true)
            notify('已进入极简悬浮模式，按 Tab 或点左上角恢复', 'info')
          }}
          alwaysOnTop={alwaysOnTop}
          onToggleAlwaysOnTop={() => void handleToggleAlwaysOnTop()}
          windowOpacity={windowOpacity}
          onChangeWindowOpacity={(v) => void handleChangeOpacity(v)}
          isMaximized={isMaximized}
        />
      )}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {!minimalMode && (
          <LibraryDrawer
            open={libraryOpen}
            onClose={() => setLibraryOpen(false)}
            onOpenOffline={() => setOfflineOpen(true)}
          />
        )}

        <main className="relative flex-1 min-w-0 h-full overflow-hidden">
          <InfiniteCanvas />
          {!minimalMode && <SwatchBar />}
          {!minimalMode && <FloatingInspector />}
          {!minimalMode && !libraryOpen && selectedIds.length === 0 && (
            <MobileBottomDock
              onOpenLibrary={() => setLibraryOpen(true)}
              onOpenOffline={() => setOfflineOpen(true)}
              onEnterMinimalMode={() => {
                setMinimalMode(true)
                notify('已进入极简看图模式，点左上角恢复', 'info')
              }}
            />
          )}

          {/* Minimal floating mode restore pill */}
          {minimalMode && (
            <div className="electron-no-drag absolute top-2 left-2 z-30 flex items-center gap-1 rounded-full border border-zinc-700/70 bg-zinc-950/60 px-2 py-1 opacity-40 backdrop-blur-sm transition-opacity hover:opacity-100">
              <button
                className="flex items-center gap-1 text-[11px] text-zinc-200 hover:text-amber-300 cursor-pointer"
                onClick={() => setMinimalMode(false)}
                title="恢复界面 (Tab)"
              >
                <Eye className="h-3.5 w-3.5" />
                恢复
              </button>
              {window.refBridge && (
                <button
                  className={`ml-1 rounded p-0.5 cursor-pointer ${alwaysOnTop ? 'text-amber-300' : 'text-zinc-400'}`}
                  onClick={() => void handleToggleAlwaysOnTop()}
                  title="置顶开关"
                >
                  <Pin className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Toast notifications */}
      <div className="pointer-events-none fixed bottom-16 right-4 z-[60] flex flex-col items-end gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl border px-3.5 py-2 text-xs shadow-xl backdrop-blur-md ${
              t.kind === 'success'
                ? 'border-emerald-500/40 bg-zinc-950/90 text-emerald-300'
                : t.kind === 'error'
                  ? 'border-rose-500/40 bg-zinc-950/90 text-rose-300'
                  : 'border-zinc-700 bg-zinc-950/90 text-zinc-200'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} onOpenOffline={() => setOfflineOpen(true)} />
      <OfflineLibraryModal open={offlineOpen} onClose={() => setOfflineOpen(false)} />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  )
}

export const App: React.FC = () => (
  <BoardProvider>
    <Workspace />
  </BoardProvider>
)
export default App
