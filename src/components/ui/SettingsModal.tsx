import React, { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  FolderPlus,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  Wifi,
  X,
} from 'lucide-react'
import { useBoard } from '../../store/boardStore'
import { clearGalleryCache } from '../../lib/galleryLoader'
import { getEffectiveGalleryBase, setCachedCustomFolders } from '../../lib/assetResolver'
import { pingGoogleDrive } from '../../lib/syncEngine'
import { GDRIVE_APPS_SCRIPT_SOURCE } from '../../lib/gdriveScriptTemplate'
import type { AssetSourceMode } from '../../types/board'

interface SettingsModalProps {
  open: boolean
  onClose: () => void
  onOpenOffline: () => void
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ open, onClose, onOpenOffline }) => {
  const {
    settings,
    serverStatus,
    updateSettings,
    refreshServerStatus,
    syncWithLan,
    syncWithGoogleDrive,
    notify,
  } = useBoard()

  const [lanInput, setLanInput] = useState(settings.lanUrl)
  const [gdriveUrlInput, setGdriveUrlInput] = useState(settings.gdriveUrl || '')
  const [gdriveTokenInput, setGdriveTokenInput] = useState(settings.gdriveToken || '')
  const [gdriveGuideOpen, setGdriveGuideOpen] = useState(false)
  const [gdriveStatusText, setGdriveStatusText] = useState('')
  const [gdriveFolderUrl, setGdriveFolderUrl] = useState('')
  const [gdriveTesting, setGdriveTesting] = useState(false)
  const [gdriveSyncing, setGdriveSyncing] = useState(false)
  const [syncProgress, setSyncProgress] = useState('')
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [selectedIp, setSelectedIp] = useState('')
  const [checking, setChecking] = useState(false)
  const [testingHost, setTestingHost] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [localHostInfo, setLocalHostInfo] = useState<{
    port: number
    lanIps: string[]
    hasLocalLibrary: boolean
    libraryPath: string
  } | null>(null)

  useEffect(() => {
    setLanInput(settings.lanUrl)
  }, [settings.lanUrl])

  useEffect(() => {
    setGdriveUrlInput(settings.gdriveUrl || '')
    setGdriveTokenInput(settings.gdriveToken || '')
  }, [settings.gdriveUrl, settings.gdriveToken])

  // Always keep Windows PC host info fresh so QR code stays visible even when testing another mode
  useEffect(() => {
    if (!open) return
    if (window.refBridge) {
      window.refBridge
        .getServerInfo()
        .then((info) => {
          setLocalHostInfo({
            port: info.port,
            lanIps: info.lanIps,
            hasLocalLibrary: info.hasLocalLibrary,
            libraryPath: info.libraryPath,
          })
        })
        .catch(() => undefined)
    } else if (serverStatus.ok) {
      setLocalHostInfo({
        port: serverStatus.port,
        lanIps: serverStatus.lanIps,
        hasLocalLibrary: serverStatus.hasLocalLibrary,
        libraryPath: serverStatus.libraryPath,
      })
    }
  }, [open, serverStatus])

  const hostIps = localHostInfo?.lanIps?.length ? localHostInfo.lanIps : serverStatus.lanIps
  const hostPort = localHostInfo?.port || serverStatus.port

  useEffect(() => {
    if (!open) return
    if (hostIps.length > 0 && !hostIps.includes(selectedIp)) {
      setSelectedIp(hostIps[0])
    }
  }, [open, hostIps, selectedIp])

  const lanShareUrl = selectedIp && hostPort ? `http://${selectedIp}:${hostPort}` : ''

  useEffect(() => {
    if (!open || !lanShareUrl) {
      setQrDataUrl('')
      return
    }
    QRCode.toDataURL(lanShareUrl, { width: 180, margin: 1, color: { dark: '#18181b', light: '#ffffff' } })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''))
  }, [open, lanShareUrl])

  if (!open) return null

  const { activeSource } = getEffectiveGalleryBase(settings, serverStatus)
  const isElectron = Boolean(window.refBridge?.isElectron)

  const handleTestLocalLan = async () => {
    if (!lanShareUrl) return
    setTestingHost(true)
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 3000)
      const res = await fetch(`${lanShareUrl}/api/status`, { signal: controller.signal, cache: 'no-store' })
      clearTimeout(timer)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      if (data?.ok) {
        notify(`局域网服务可达：${lanShareUrl}（${data.hasLocalLibrary ? '离线图库已就绪' : '尚未配置离线图库'}）`, 'success')
      } else {
        throw new Error('响应异常')
      }
    } catch {
      notify('无法通过局域网 IP 访问，请检查 Windows 防火墙是否放行 NekoRef / 4789 端口', 'error')
    } finally {
      setTestingHost(false)
    }
  }

  const handleSourceChange = async (mode: AssetSourceMode) => {
    clearGalleryCache()
    const nextLan = mode === 'lan' ? lanInput.trim() : settings.lanUrl
    updateSettings({ sourceMode: mode, lanUrl: nextLan })
    if (mode === 'lan' && !nextLan) {
      await refreshServerStatus('')
      notify('已切换到局域网模式；若这台就是主机，直接用下方二维码让安卓扫码即可', 'info')
      return
    }
    await refreshServerStatus(mode === 'lan' ? nextLan : undefined)
    notify(`素材源已切换为：${mode === 'auto' ? '自动（离线优先）' : mode === 'lan' ? '局域网电脑' : '在线图库'}`, 'info')
  }

  const handleTestLan = async () => {
    setChecking(true)
    try {
      const cleaned = lanInput.trim().replace(/\/+$/, '')
      updateSettings({ lanUrl: cleaned, sourceMode: 'lan' })
      clearGalleryCache()
      const status = await refreshServerStatus(cleaned)
      if (status.ok && status.hasLocalLibrary) {
        notify('已成功连接到电脑离线图库！', 'success')
      } else if (status.ok) {
        notify('已连上电脑，但电脑尚未配置离线图库', 'info')
      } else {
        notify('连接失败，请确认电脑端已开启且手机在同一 Wi-Fi', 'error')
      }
    } finally {
      setChecking(false)
    }
  }

  const handlePickLibraryDir = async () => {
    if (!window.refBridge) return
    const res = await window.refBridge.pickLibraryDir()
    if (res.ok) {
      clearGalleryCache()
      await refreshServerStatus()
      notify('已更新本地离线图库目录', 'success')
    } else if (res.message) {
      notify(res.message, 'error')
    }
  }

  const handleAddCustomFolder = async () => {
    if (!window.refBridge) return
    const res = await window.refBridge.addCustomFolder()
    if (res.ok && res.customFolders) {
      setCachedCustomFolders(res.customFolders)
      await refreshServerStatus()
      notify('已挂载个人参考文件夹', 'success')
    }
  }

  const handleRemoveCustomFolder = async (idx: number) => {
    if (!window.refBridge) return
    const res = await window.refBridge.removeCustomFolder(idx)
    if (res.ok && res.customFolders) {
      setCachedCustomFolders(res.customFolders)
      await refreshServerStatus()
    }
  }

  const handleToggleSfw = () => {
    if (settings.sfwOnly) {
      const ok = window.confirm('关闭安全模式将显示 18+ 成人向人体素体姿势与内衣/性感穿搭参考。请确认您已年满 18 周岁。')
      if (!ok) return
    }
    updateSettings({ sfwOnly: !settings.sfwOnly })
    notify(settings.sfwOnly ? '已关闭 SFW 安全模式' : '已开启 SFW 安全模式', 'info')
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-zinc-700/80 bg-zinc-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <h2 className="text-base font-semibold text-zinc-100">设置与跨端连接</h2>
          <button
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-5 overflow-y-auto p-5 slim-scroll">
          {/* Source mode */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">素材库数据源</h3>
              <span className="flex items-center gap-1 text-xs text-zinc-300">
                <CheckCircle2 className={`h-3.5 w-3.5 ${activeSource === 'local' ? 'text-emerald-400' : activeSource === 'lan' ? 'text-sky-400' : 'text-amber-400'}`} />
                当前：{activeSource === 'local' ? '本地离线秒开' : activeSource === 'lan' ? '局域网电脑' : '在线 CDN'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'auto' as const, label: '自动（推荐）', icon: HardDrive, desc: '有离线优先离线' },
                { id: 'lan' as const, label: '局域网电脑', icon: Wifi, desc: '安卓连 PC 图库' },
                { id: 'online' as const, label: '在线图库', icon: Cloud, desc: '免本地 1.5GB' },
              ].map((m) => (
                <button
                  key={m.id}
                  className={`flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition cursor-pointer ${
                    settings.sourceMode === m.id
                      ? 'border-amber-400 bg-amber-500/12 text-amber-200'
                      : 'border-zinc-800 bg-zinc-950/60 text-zinc-300 hover:border-zinc-700'
                  }`}
                  onClick={() => void handleSourceChange(m.id)}
                >
                  <m.icon className="h-4 w-4" />
                  <span className="text-xs font-medium">{m.label}</span>
                  <span className="text-[10px] text-zinc-500">{m.desc}</span>
                </button>
              ))}
            </div>

            {settings.sourceMode === 'lan' && (
              <div className="mt-2.5 flex flex-col gap-1.5">
                {isElectron && (
                  <p className="text-[11px] text-sky-300/90">
                    💡 这台电脑本身就是局域网主机：保持「自动」模式，用安卓扫描下方二维码即可。只有连接<strong>另一台电脑</strong>的 NekoRef 时才需要在这里填写对方地址。
                  </p>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={lanInput}
                    onChange={(e) => setLanInput(e.target.value)}
                    placeholder={lanShareUrl || '例如 http://192.168.1.10:4789'}
                    className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 outline-none focus:border-amber-400"
                  />
                  <button
                    className="flex items-center gap-1 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-sky-400 cursor-pointer disabled:opacity-50"
                    disabled={checking}
                    onClick={() => void handleTestLan()}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
                    连接
                  </button>
                </div>
              </div>
            )}

            {isElectron && (
              <div className="mt-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-zinc-200">本地离线图库目录 (library-data)</p>
                    <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                      {serverStatus.hasLocalLibrary ? serverStatus.libraryPath : '未检测到本地图库（当前回退在线模式）'}
                    </p>
                  </div>
                  <button
                    className="flex shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700 cursor-pointer"
                    onClick={() => void handlePickLibraryDir()}
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    选择目录
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Electron custom folders */}
          {isElectron && (
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">个人参考文件夹</h3>
                <button
                  className="flex items-center gap-1 rounded-lg bg-zinc-800 px-2 py-1 text-[11px] text-amber-300 hover:bg-zinc-700 cursor-pointer"
                  onClick={() => void handleAddCustomFolder()}
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  添加文件夹
                </button>
              </div>
              {serverStatus.customFolders.length === 0 ? (
                <p className="rounded-xl border border-dashed border-zinc-800 p-3 text-xs text-zinc-500">
                  可把你电脑里收藏的画集、草稿参考文件夹挂载进来，会显示在左侧「收藏/本地 → 文件夹」中。
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {serverStatus.customFolders.map((f) => (
                    <div
                      key={f.path}
                      className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-zinc-200">{f.name}</p>
                        <p className="truncate text-[10px] text-zinc-500">{f.path}</p>
                      </div>
                      <button
                        className="ml-2 rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400 cursor-pointer"
                        onClick={() => void handleRemoveCustomFolder(f.index)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Android LAN QR + Board Sync */}
          <section className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
            <div className="mb-2.5 flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-sky-400" />
              <h3 className="text-xs font-semibold text-zinc-200">安卓平板 / 手机局域网直连</h3>
            </div>

            {lanShareUrl ? (
              <div className="flex flex-col items-center gap-3 sm:flex-row">
                {qrDataUrl && (
                  <img
                    src={qrDataUrl}
                    alt="LAN QR Code"
                    className="h-32 w-32 rounded-lg bg-white p-1.5 shrink-0"
                  />
                )}
                <div className="flex flex-1 flex-col gap-2 text-xs text-zinc-300">
                  <p className="leading-relaxed text-zinc-400">
                    让安卓手机/平板和这台电脑连在<strong className="text-zinc-200">同一个 Wi-Fi</strong>，用浏览器扫码即可直接离线浏览 1.4 万张参考图，点浏览器菜单「添加到主屏幕」即成 App。
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {hostIps.length > 1 && (
                      <select
                        value={selectedIp}
                        onChange={(e) => setSelectedIp(e.target.value)}
                        className="rounded bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200"
                      >
                        {hostIps.map((ip) => (
                          <option key={ip} value={ip}>{ip}</option>
                        ))}
                      </select>
                    )}
                    <button
                      className="rounded bg-zinc-800 px-2.5 py-1 font-mono text-[11px] text-sky-300 hover:bg-zinc-700 cursor-pointer"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(lanShareUrl)
                          notify('已复制局域网地址', 'success')
                        } catch {
                          notify(lanShareUrl, 'info')
                        }
                      }}
                    >
                      {lanShareUrl}
                    </button>
                    <button
                      className="flex items-center gap-1 rounded bg-sky-500/20 px-2 py-1 text-[11px] text-sky-300 hover:bg-sky-500/30 cursor-pointer disabled:opacity-50"
                      disabled={testingHost}
                      onClick={() => void handleTestLocalLan()}
                    >
                      <RefreshCw className={`h-3 w-3 ${testingHost ? 'animate-spin' : ''}`} />
                      测试局域网访问
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      className="flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-[11px] font-semibold text-zinc-950 hover:bg-sky-400 cursor-pointer disabled:opacity-50"
                      disabled={syncing || gdriveSyncing}
                      onClick={async () => {
                        setSyncing(true)
                        setSyncProgress('正在连接局域网...')
                        try {
                          await syncWithLan((m) => setSyncProgress(m))
                        } catch (err) {
                          notify(err instanceof Error ? err.message : '局域网双向同步失败', 'error')
                        } finally {
                          setSyncing(false)
                          setSyncProgress('')
                        }
                      }}
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                      {syncing ? '同步中...' : '一键局域网双向同步（素材+收藏+画板）'}
                    </button>
                    {syncing && syncProgress && (
                      <span className="text-[11px] text-sky-300">{syncProgress}</span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2 text-xs text-zinc-500">
                <p>当前未检测到本地局域网服务（请使用 Windows 桌面版或 `npm run dev` 启动以开启局域网扫码）。</p>
                {settings.sourceMode === 'lan' && settings.lanUrl.trim() && (
                  <button
                    className="self-start flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-[11px] font-semibold text-zinc-950 hover:bg-sky-400 cursor-pointer disabled:opacity-50"
                    disabled={syncing || gdriveSyncing}
                    onClick={async () => {
                      setSyncing(true)
                      setSyncProgress('正在连接局域网...')
                      try {
                        await syncWithLan((m) => setSyncProgress(m))
                      } catch (err) {
                        notify(err instanceof Error ? err.message : '局域网双向同步失败', 'error')
                      } finally {
                        setSyncing(false)
                        setSyncProgress('')
                      }
                    }}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                    {syncing ? syncProgress || '同步中...' : '一键局域网双向同步（素材+收藏+画板）'}
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Google Drive two-way cloud sync */}
          <section className="rounded-xl border border-indigo-500/30 bg-indigo-500/6 p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud className="h-4 w-4 text-indigo-300" />
                <h3 className="text-xs font-semibold text-indigo-100">Google Drive 谷歌云盘跨网同步</h3>
              </div>
              {settings.lastSyncAt && (
                <span className="text-[10px] text-zinc-400">
                  上次同步：{new Date(settings.lastSyncAt).toLocaleString()}
                </span>
              )}
            </div>
            <p className="mb-2.5 text-[11px] leading-relaxed text-zinc-400">
              把你上传/粘贴的个人素材、收藏夹和画板直接存到你自己的 Google Drive（<code className="text-indigo-300">NekoRef/uploads/</code>），出门跨网也能在电脑和安卓间双向同步。
            </p>

            <div className="flex flex-col gap-2">
              <input
                type="text"
                value={gdriveUrlInput}
                onChange={(e) => setGdriveUrlInput(e.target.value)}
                onBlur={() => updateSettings({ gdriveUrl: gdriveUrlInput.trim() })}
                placeholder="粘贴 Apps Script 链接：https://script.google.com/macros/s/.../exec"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 outline-none focus:border-indigo-400"
              />
              <div className="flex flex-wrap gap-2">
                <input
                  type="password"
                  value={gdriveTokenInput}
                  onChange={(e) => setGdriveTokenInput(e.target.value)}
                  onBlur={() => updateSettings({ gdriveToken: gdriveTokenInput.trim() })}
                  placeholder="访问口令（默认 nekoref-2026）"
                  className="flex-1 min-w-[140px] rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 outline-none focus:border-indigo-400"
                />
                <button
                  className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700 cursor-pointer disabled:opacity-50"
                  disabled={gdriveTesting || gdriveSyncing}
                  onClick={async () => {
                    const url = gdriveUrlInput.trim()
                    const token = gdriveTokenInput.trim()
                    updateSettings({ gdriveUrl: url, gdriveToken: token })
                    setGdriveTesting(true)
                    setGdriveStatusText('')
                    try {
                      const useProxy = Boolean(serverStatus.ok && serverStatus.hasOnlineProxy)
                      const info = await pingGoogleDrive(url, token, useProxy)
                      setGdriveFolderUrl(info.folderUrl)
                      setGdriveStatusText(`连接成功！云盘目录「${info.folderName}」内已有 ${info.uploadCount} 张素材`)
                      notify('Google Drive 连接成功！', 'success')
                    } catch (err) {
                      setGdriveStatusText(`连接失败：${err instanceof Error ? err.message : '未知错误'}`)
                      notify('Google Drive 连接失败', 'error')
                    } finally {
                      setGdriveTesting(false)
                    }
                  }}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${gdriveTesting ? 'animate-spin' : ''}`} />
                  测试连接
                </button>
                <button
                  className="flex items-center gap-1 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400 cursor-pointer disabled:opacity-50"
                  disabled={gdriveSyncing || syncing}
                  onClick={async () => {
                    const url = gdriveUrlInput.trim()
                    const token = gdriveTokenInput.trim()
                    updateSettings({ gdriveUrl: url, gdriveToken: token })
                    setGdriveSyncing(true)
                    setSyncProgress('正在连接 Google Drive...')
                    try {
                      await syncWithGoogleDrive(url, token, (m) => setSyncProgress(m))
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Google Drive 同步失败', 'error')
                    } finally {
                      setGdriveSyncing(false)
                      setSyncProgress('')
                    }
                  }}
                >
                  <Upload className={`h-3.5 w-3.5 ${gdriveSyncing ? 'animate-bounce' : ''}`} />
                  {gdriveSyncing ? '同步中...' : '一键双向同步'}
                </button>
              </div>

              {(gdriveStatusText || (gdriveSyncing && syncProgress)) && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-zinc-950/70 px-2.5 py-1.5 text-[11px] text-indigo-200">
                  <span>{gdriveSyncing && syncProgress ? syncProgress : gdriveStatusText}</span>
                  {gdriveFolderUrl && (
                    <a
                      href={gdriveFolderUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-auto inline-flex items-center gap-0.5 text-sky-300 hover:underline"
                    >
                      打开云盘 <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}

              <button
                className="mt-0.5 flex items-center justify-between rounded-lg bg-zinc-950/50 px-2.5 py-1.5 text-[11px] text-zinc-300 hover:bg-zinc-800/70 cursor-pointer"
                onClick={() => setGdriveGuideOpen((o) => !o)}
              >
                <span>首次使用：3 步免费部署 Google Apps Script（含一键复制脚本）</span>
                {gdriveGuideOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>

              {gdriveGuideOpen && (
                <div className="flex flex-col gap-2 rounded-lg border border-zinc-800 bg-zinc-950/80 p-3 text-[11px] leading-relaxed text-zinc-300">
                  <ol className="list-decimal space-y-1 pl-4">
                    <li>打开 <code className="text-sky-300">https://script.google.com/</code> 新建项目，清空原有代码并粘贴下方脚本（可自行修改脚本顶部的 <code className="text-amber-300">TOKEN</code> 口令）。</li>
                    <li>点右上角 <strong>「部署 → 新建部署」</strong>，类型选 <strong>「网页应用」</strong>，执行身份选 <strong>「我」</strong>，谁可以访问选 <strong>「所有人」</strong>。</li>
                    <li>按提示完成一次 Google 授权后，复制生成的 <code className="text-sky-300">https://script.google.com/macros/s/.../exec</code> 链接填到上方，并输入相同口令即可。</li>
                  </ol>
                  <button
                    className="self-start flex items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-1.5 text-[11px] font-medium text-amber-300 hover:bg-zinc-700 cursor-pointer"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(GDRIVE_APPS_SCRIPT_SOURCE)
                        notify('已复制 Google Apps Script 同步脚本到剪贴板！', 'success')
                      } catch {
                        notify('复制失败，请手动打开项目里的 scripts/google-drive-sync.gs', 'error')
                      }
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    一键复制同步脚本
                  </button>
                  <p className="text-[10px] text-zinc-500">
                    提示：单张图片建议 10–15 MB 以内；Windows 和安卓填入同一个链接与口令即可跨网互通。
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* Offline pack entry */}
          <section className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/8 p-3.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-emerald-200">本机可选离线图库包（推荐手机/平板）</p>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                可按子库勾选下载到设备本地，支持精简缩略图模式、断点续传和单独清理。
              </p>
            </div>
            <button
              className="flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 cursor-pointer"
              onClick={() => {
                onClose()
                onOpenOffline()
              }}
            >
              <HardDrive className="h-3.5 w-3.5" />
              管理
            </button>
          </section>

          {/* Safety */}
          <section className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
            <div className="flex items-center gap-2.5">
              {settings.sfwOnly ? (
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
              ) : (
                <ShieldAlert className="h-5 w-5 text-rose-400" />
              )}
              <div>
                <p className="text-xs font-semibold text-zinc-200">安全模式（SFW）</p>
                <p className="text-[11px] text-zinc-500">默认隐藏 18+ 素体姿势与性感/内衣穿搭分类</p>
              </div>
            </div>
            <button
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                settings.sfwOnly ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
              }`}
              onClick={handleToggleSfw}
            >
              {settings.sfwOnly ? '已开启' : '已关闭'}
            </button>
          </section>
        </div>
      </div>
    </div>
  )
}
