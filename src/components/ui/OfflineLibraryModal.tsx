import React, { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Download, HardDrive, Loader2, Pause, Trash2, Wifi, X } from 'lucide-react'
import { useBoard } from '../../store/boardStore'
import { clearGalleryCache } from '../../lib/galleryLoader'
import {
  deleteOfflinePack,
  downloadOfflinePack,
  formatBytes,
  getDownloadSourceLabel,
  getOfflinePackStates,
  OFFLINE_PACKS,
  subscribeOfflineState,
  type DownloadProgress,
  type OfflinePackId,
  type OfflineQuality,
} from '../../lib/mobileOfflineStore'

interface OfflineLibraryModalProps {
  open: boolean
  onClose: () => void
}

export const OfflineLibraryModal: React.FC<OfflineLibraryModalProps> = ({ open, onClose }) => {
  const { settings, serverStatus, notify } = useBoard()
  const [quality, setQuality] = useState<OfflineQuality>('thumb')
  const [states, setStates] = useState(() => getOfflinePackStates())
  const [progressMap, setProgressMap] = useState<Record<string, DownloadProgress>>({})
  const abortMapRef = useRef<Map<OfflinePackId, AbortController>>(new Map())

  useEffect(() => {
    setStates(getOfflinePackStates())
    return subscribeOfflineState(() => {
      setStates(getOfflinePackStates())
    })
  }, [open])

  if (!open) return null

  const sourceLabel = getDownloadSourceLabel(settings, serverStatus)
  const totalDownloadedBytes = states.reduce((sum, s) => sum + (s.bytes || 0), 0)
  const readyCount = states.filter((s) => s.hasJson && s.downloadedFiles > 0).length

  const startDownload = async (packId: OfflinePackId) => {
    if (abortMapRef.current.has(packId)) return
    const controller = new AbortController()
    abortMapRef.current.set(packId, controller)

    setProgressMap((prev) => ({
      ...prev,
      [packId]: { packId, done: 0, total: 1, bytes: 0, status: 'downloading' },
    }))

    try {
      await downloadOfflinePack(
        packId,
        quality,
        settings,
        serverStatus,
        (prog) => {
          setProgressMap((prev) => ({ ...prev, [packId]: prog }))
        },
        controller.signal
      )
      clearGalleryCache()
      if (!controller.signal.aborted) {
        notify('离线图库包已下载完成！', 'success')
      } else {
        notify('已暂停下载（已保存进度，可随时续传）', 'info')
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        const msg = err instanceof Error ? err.message : '下载失败'
        setProgressMap((prev) => ({
          ...prev,
          [packId]: { packId, done: 0, total: 1, bytes: 0, status: 'error', error: msg },
        }))
        notify(`下载失败：${msg}`, 'error')
      }
    } finally {
      abortMapRef.current.delete(packId)
      setStates(getOfflinePackStates())
    }
  }

  const pauseDownload = (packId: OfflinePackId) => {
    const controller = abortMapRef.current.get(packId)
    if (controller) controller.abort()
  }

  const handleDelete = async (packId: OfflinePackId, title: string) => {
    const ok = window.confirm(`确定要清理「${title}」的本地离线缓存吗？`)
    if (!ok) return
    pauseDownload(packId)
    await deleteOfflinePack(packId)
    clearGalleryCache()
    setProgressMap((prev) => {
      const next = { ...prev }
      delete next[packId]
      return next
    })
    notify(`已清理「${title}」离线数据`, 'info')
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-zinc-700/80 bg-zinc-900 shadow-2xl safe-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-emerald-400" />
            <h2 className="text-base font-semibold text-zinc-100">本机离线图库管理</h2>
          </div>
          <button
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-3 overflow-y-auto p-4 slim-scroll">
          {/* Summary + Quality tier */}
          <div className="flex flex-col gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-zinc-300">
                已离线 <strong className="text-emerald-300">{readyCount} / {OFFLINE_PACKS.length}</strong> 个子库 · 占用{' '}
                <strong className="text-zinc-100">{formatBytes(totalDownloadedBytes)}</strong>
              </span>
              <span className="flex items-center gap-1 rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-sky-300">
                <Wifi className="h-3 w-3" />
                拉取源：{sourceLabel}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                className={`rounded-xl border px-3 py-2 text-left text-xs transition cursor-pointer ${
                  quality === 'thumb'
                    ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                }`}
                onClick={() => setQuality('thumb')}
              >
                <div className="font-semibold">精简模式（推荐手机）</div>
                <div className="mt-0.5 text-[10px] opacity-80">仅下载缩略图 · 省空间秒开</div>
              </button>
              <button
                className={`rounded-xl border px-3 py-2 text-left text-xs transition cursor-pointer ${
                  quality === 'full'
                    ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                }`}
                onClick={() => setQuality('full')}
              >
                <div className="font-semibold">高清原图模式</div>
                <div className="mt-0.5 text-[10px] opacity-80">缩略图 + 原图 · 平板推荐</div>
              </button>
            </div>
            <p className="text-[11px] text-zinc-500">
              支持断点续传：连上电脑 Wi-Fi 后把数据源设为「局域网电脑」，下载速度最快。你也可以直接从「收藏/本地」导入手机相册里的参考图。
            </p>
          </div>

          {/* Pack cards */}
          <div className="flex flex-col gap-2">
            {OFFLINE_PACKS.map((pack) => {
              const st = states.find((s) => s.id === pack.id)
              const prog = progressMap[pack.id]
              const isDownloading = prog?.status === 'downloading'
              const pct =
                prog && prog.total > 0
                  ? Math.min(100, Math.round((prog.done / prog.total) * 100))
                  : st && st.hasJson && st.downloadedFiles > 0
                    ? 100
                    : 0

              return (
                <div
                  key={pack.id}
                  className="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-medium text-zinc-100">{pack.title}</span>
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                          {pack.countLabel}
                        </span>
                        {st && st.hasJson && st.downloadedFiles > 0 && !isDownloading && (
                          <span className="flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            {st.quality === 'full' ? '高清已离线' : '精简已离线'}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-400">{pack.subtitle}</p>
                      <p className="mt-0.5 text-[10px] text-zinc-500">
                        预估体积：{quality === 'full' ? pack.fullSizeLabel : pack.thumbSizeLabel}
                        {st && st.bytes > 0 ? ` · 本机已存 ${formatBytes(st.bytes)}（${st.downloadedFiles} 张）` : ''}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {isDownloading ? (
                        <button
                          className="flex h-9 items-center gap-1 rounded-xl bg-amber-500/20 px-3 text-xs font-medium text-amber-300 cursor-pointer"
                          onClick={() => pauseDownload(pack.id)}
                        >
                          <Pause className="h-3.5 w-3.5" />
                          暂停
                        </button>
                      ) : (
                        <button
                          className="flex h-9 items-center gap-1 rounded-xl bg-emerald-500/20 px-3 text-xs font-medium text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
                          onClick={() => void startDownload(pack.id)}
                        >
                          <Download className="h-3.5 w-3.5" />
                          {st && st.hasJson && st.downloadedFiles > 0 ? '补齐/升级' : '下载'}
                        </button>
                      )}
                      {st && st.downloadedFiles > 0 && (
                        <button
                          className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 text-zinc-500 hover:text-rose-400 cursor-pointer"
                          title="清理该包离线缓存"
                          onClick={() => void handleDelete(pack.id, pack.title)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {(isDownloading || prog?.status === 'paused' || prog?.status === 'error') && (
                    <div className="flex flex-col gap-1">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                        <div
                          className={`h-full rounded-full transition-all duration-200 ${
                            prog.status === 'error' ? 'bg-rose-500' : isDownloading ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-zinc-400">
                        <span className="flex items-center gap-1">
                          {isDownloading && <Loader2 className="h-3 w-3 animate-spin text-emerald-400" />}
                          {prog.status === 'error'
                            ? `出错：${prog.error}`
                            : prog.status === 'paused'
                              ? `已暂停 · ${prog.done} / ${prog.total}`
                              : `下载中 ${prog.done} / ${prog.total}`}
                        </span>
                        <span className="font-mono">{formatBytes(prog.bytes)} · {pct}%</span>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
