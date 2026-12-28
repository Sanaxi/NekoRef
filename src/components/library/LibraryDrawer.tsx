import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Dices,
  FolderOpen,
  HardDrive,
  Layers,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import type {
  CharacterCardItem,
  CostumeItem,
  CustomLocalImage,
  GalleryTab,
  PortraitItem,
  PoseGroup,
  PoseItem,
} from '../../types/gallery'
import type { DragAssetPayload } from '../../types/board'
import { useBoard } from '../../store/boardStore'
import {
  fetchCustomFolderFiles,
  getEffectiveGalleryBase,
  poseFullRelative,
  poseThumbRelative,
  resolveAssetUrl,
} from '../../lib/assetResolver'
import {
  clearGalleryCache,
  costumeSourceLabel,
  groupPoses,
  isCostumeSfw,
  isPoseSfw,
  loadCharacters,
  loadCostumes,
  loadPortraits,
  loadPoses,
  POSE_ANGLE_ORDER,
} from '../../lib/galleryLoader'
import { AssetLightbox, type LightboxTarget } from './AssetLightbox'
import { isPackOffline } from '../../lib/mobileOfflineStore'

const PAGE_SIZE = 60

interface LibraryDrawerProps {
  open: boolean
  onClose: () => void
  onOpenOffline: () => void
}

const TABS: { id: GalleryTab; label: string }[] = [
  { id: 'character', label: '角色卡' },
  { id: 'pose', label: '姿势' },
  { id: 'costume', label: '服装' },
  { id: 'portrait', label: '人像' },
  { id: 'local', label: '收藏/本地' },
]

export const LibraryDrawer: React.FC<LibraryDrawerProps> = ({ open, onClose, onOpenOffline }) => {
  const {
    settings,
    serverStatus,
    favorites,
    uploads,
    uploadUrls,
    addImageAsset,
    addLocalFiles,
    toggleFavorite,
    isFavorite,
    deleteUpload,
    notify,
  } = useBoard()

  const [tab, setTab] = useState<GalleryTab>('character')
  const [query, setQuery] = useState('')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [lightbox, setLightbox] = useState<LightboxTarget>(null)

  // Raw datasets (loaded lazily)
  const [characters, setCharacters] = useState<CharacterCardItem[] | null>(null)
  const [poses, setPoses] = useState<PoseItem[] | null>(null)
  const [costumes, setCostumes] = useState<CostumeItem[] | null>(null)
  const [portraits, setPortraits] = useState<PortraitItem[] | null>(null)
  const [folderImages, setFolderImages] = useState<CustomLocalImage[]>([])
  const [folderLoading, setFolderLoading] = useState(false)

  // Filters
  const [charCat, setCharCat] = useState('全部')
  const [charStyle, setCharStyle] = useState('全部')
  const [charGender, setCharGender] = useState('全部')

  const [poseSys, setPoseSys] = useState('全部')
  const [poseCat, setPoseCat] = useState('全部')
  const [poseAngle, setPoseAngle] = useState('全部')
  const [poseUseDepth, setPoseUseDepth] = useState(settings.defaultPoseDepth)
  const [poseGrouped, setPoseGrouped] = useState(true)

  const [costumeTier, setCostumeTier] = useState<'全部' | '现实' | '二次元'>('全部')
  const [costumeSource, setCostumeSource] = useState('全部')
  const [costumeCat, setCostumeCat] = useState('全部')

  const [portraitZone, setPortraitZone] = useState('全部')
  const [portraitLen, setPortraitLen] = useState('全部')
  const [portraitHair, setPortraitHair] = useState('全部')
  const [portraitPick, setPortraitPick] = useState<'全部' | '精选' | '热门'>('全部')

  const [localSub, setLocalSub] = useState<'fav' | 'uploads' | 'folders'>('fav')
  const [multiMode, setMultiMode] = useState(false)
  const [multiSelected, setMultiSelected] = useState<Array<{ key: string; payload: DragAssetPayload }>>([])
  const fileInputRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const toggleMultiPick = (key: string, payload: DragAssetPayload) => {
    setMultiSelected((prev) => {
      if (prev.some((x) => x.key === key)) return prev.filter((x) => x.key !== key)
      return [...prev, { key, payload }]
    })
  }

  const handleCommitMultiPick = async () => {
    if (multiSelected.length === 0) return
    const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(multiSelected.length))))
    for (let i = 0; i < multiSelected.length; i++) {
      const col = i % cols
      const row = Math.floor(i / cols)
      await addImageAsset(multiSelected[i].payload, { x: (col - (cols - 1) / 2) * 320, y: row * 380 - 120 })
    }
    notify(`已批量添加 ${multiSelected.length} 张参考图到画布`, 'success')
    setMultiSelected([])
    setMultiMode(false)
    if (window.innerWidth < 768) onClose()
  }

  const tabIsOffline =
    (tab === 'character' && isPackOffline('character')) ||
    (tab === 'pose' && isPackOffline(poseUseDepth ? 'pose-depth' : 'pose-white')) ||
    (tab === 'costume' && (isPackOffline('costume-real') || isPackOffline('costume-shisei'))) ||
    (tab === 'portrait' && isPackOffline('portrait'))

  const { activeSource } = getEffectiveGalleryBase(settings, serverStatus)
  const sourceSig = `${settings.sourceMode}|${settings.lanUrl}|${serverStatus.ok}|${serverStatus.hasLocalLibrary}|${serverStatus.libraryPath}`

  // Reset cached tab datasets whenever the effective source changes
  useEffect(() => {
    setCharacters(null)
    setPoses(null)
    setCostumes(null)
    setPortraits(null)
    setError('')
  }, [sourceSig])

  // Reset pagination when filters/tab/query change
  useEffect(() => {
    setVisibleCount(PAGE_SIZE)
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }, [
    tab,
    query,
    charCat,
    charStyle,
    charGender,
    poseSys,
    poseCat,
    poseAngle,
    poseGrouped,
    costumeTier,
    costumeSource,
    costumeCat,
    portraitZone,
    portraitLen,
    portraitHair,
    portraitPick,
    localSub,
    settings.sfwOnly,
  ])

  // Lazy load active tab data
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setError('')

    const ensure = async () => {
      if (tab === 'character' && !characters) {
        setLoading(true)
        try {
          const data = await loadCharacters(settings, serverStatus)
          if (!cancelled) setCharacters(data)
        } catch (e) {
          if (!cancelled) setError(e instanceof Error ? e.message : '加载角色卡失败')
        } finally {
          if (!cancelled) setLoading(false)
        }
      } else if (tab === 'pose' && !poses) {
        setLoading(true)
        try {
          const data = await loadPoses(settings, serverStatus)
          if (!cancelled) setPoses(data)
        } catch (e) {
          if (!cancelled) setError(e instanceof Error ? e.message : '加载姿势库失败')
        } finally {
          if (!cancelled) setLoading(false)
        }
      } else if (tab === 'costume' && !costumes) {
        setLoading(true)
        try {
          const data = await loadCostumes(settings, serverStatus)
          if (!cancelled) setCostumes(data)
        } catch (e) {
          if (!cancelled) setError(e instanceof Error ? e.message : '加载服装库失败')
        } finally {
          if (!cancelled) setLoading(false)
        }
      } else if (tab === 'portrait' && !portraits) {
        setLoading(true)
        try {
          const data = await loadPortraits(settings, serverStatus)
          if (!cancelled) setPortraits(data)
        } catch (e) {
          if (!cancelled) setError(e instanceof Error ? e.message : '加载人像库失败')
        } finally {
          if (!cancelled) setLoading(false)
        }
      }
    }
    void ensure()
    return () => {
      cancelled = true
    }
  }, [open, tab, characters, poses, costumes, portraits, settings, serverStatus])

  // Reload custom folder images when folders change
  useEffect(() => {
    if (!open || tab !== 'local' || localSub !== 'folders') return
    if (!serverStatus.customFolders.length) {
      setFolderImages([])
      return
    }
    let cancelled = false
    setFolderLoading(true)
    Promise.all(serverStatus.customFolders.map((f) => fetchCustomFolderFiles(f.index, settings)))
      .then((lists) => {
        if (!cancelled) setFolderImages(lists.flat())
      })
      .finally(() => {
        if (!cancelled) setFolderLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, tab, localSub, serverStatus.customFolders, settings])

  const q = query.trim().toLowerCase()

  // Derived filter options
  const charCats = useMemo(() => ['全部', ...Array.from(new Set((characters || []).map((c) => c.分类)))], [characters])
  const poseSystems = useMemo(
    () =>
      ['全部', ...Array.from(new Set((poses || []).filter((p) => !settings.sfwOnly || isPoseSfw(p)).map((p) => p.体系)))],
    [poses, settings.sfwOnly]
  )
  const poseCats = useMemo(() => {
    const base = (poses || []).filter(
      (p) => (!settings.sfwOnly || isPoseSfw(p)) && (poseSys === '全部' || p.体系 === poseSys)
    )
    return ['全部', ...Array.from(new Set(base.map((p) => p.分类)))]
  }, [poses, poseSys, settings.sfwOnly])
  const costumeCats = useMemo(() => {
    const base = (costumes || []).filter(
      (c) =>
        (!settings.sfwOnly || isCostumeSfw(c)) &&
        (costumeTier === '全部' || c.一级分类 === costumeTier) &&
        (costumeSource === '全部' || costumeSourceLabel(c) === costumeSource)
    )
    return ['全部', ...Array.from(new Set(base.map((c) => c.分类)))]
  }, [costumes, costumeTier, costumeSource, settings.sfwOnly])
  const portraitHairs = useMemo(() => {
    const base = (portraits || []).filter((p) => portraitLen === '全部' || p.发长 === portraitLen)
    return ['全部', ...Array.from(new Set(base.map((p) => p.发型名称)))]
  }, [portraits, portraitLen])

  // Filtered lists
  const filteredCharacters = useMemo(() => {
    return (characters || []).filter((c) => {
      if (charCat !== '全部' && c.分类 !== charCat) return false
      if (charStyle !== '全部' && c.画风 !== charStyle) return false
      if (charGender !== '全部' && c.性别 !== charGender) return false
      if (q && !(c.检索 || `${c.标题} ${c.姓名} ${c.分类} ${c.穿搭摘要} ${c.发型}`).toLowerCase().includes(q)) return false
      return true
    })
  }, [characters, charCat, charStyle, charGender, q])

  const filteredPosesRaw = useMemo(() => {
    return (poses || []).filter((p) => {
      if (settings.sfwOnly && !isPoseSfw(p)) return false
      if (poseSys !== '全部' && p.体系 !== poseSys) return false
      if (poseCat !== '全部' && p.分类 !== poseCat) return false
      if (poseAngle !== '全部' && p.角度 !== poseAngle) return false
      if (q && !(p.检索 || `${p.姿势名称} ${p.分类} ${p.体系} ${p.角度}`).toLowerCase().includes(q)) return false
      return true
    })
  }, [poses, settings.sfwOnly, poseSys, poseCat, poseAngle, q])

  const filteredPoseGroups = useMemo(() => groupPoses(filteredPosesRaw), [filteredPosesRaw])

  const filteredCostumes = useMemo(() => {
    return (costumes || []).filter((c) => {
      if (settings.sfwOnly && !isCostumeSfw(c)) return false
      if (costumeTier !== '全部' && c.一级分类 !== costumeTier) return false
      if (costumeSource !== '全部' && costumeSourceLabel(c) !== costumeSource) return false
      if (costumeCat !== '全部' && c.分类 !== costumeCat) return false
      if (q && !(c.检索 || `${c.服装名称} ${c.分类} ${c.关键词} ${(c.标签 || []).join(' ')}`).toLowerCase().includes(q)) {
        return false
      }
      return true
    })
  }, [costumes, settings.sfwOnly, costumeTier, costumeSource, costumeCat, q])

  const filteredPortraits = useMemo(() => {
    return (portraits || []).filter((p) => {
      if (portraitZone !== '全部' && p.分区 !== portraitZone) return false
      if (portraitLen !== '全部' && p.发长 !== portraitLen) return false
      if (portraitHair !== '全部' && p.发型名称 !== portraitHair) return false
      if (portraitPick === '精选' && !p.精选) return false
      if (portraitPick === '热门' && !p.热门) return false
      if (q && !(p.检索 || `${p.标题} ${p.发型名称} ${p.分区} ${p.发长}`).toLowerCase().includes(q)) return false
      return true
    })
  }, [portraits, portraitZone, portraitLen, portraitHair, portraitPick, q])

  const handleRandomPractice = async () => {
    try {
      const [allPoses, allCostumes, allPortraits] = await Promise.all([
        poses ? Promise.resolve(poses) : loadPoses(settings, serverStatus),
        costumes ? Promise.resolve(costumes) : loadCostumes(settings, serverStatus),
        portraits ? Promise.resolve(portraits) : loadPortraits(settings, serverStatus),
      ])
      if (!poses) setPoses(allPoses)
      if (!costumes) setCostumes(allCostumes)
      if (!portraits) setPortraits(allPortraits)

      const safePoses = allPoses.filter((p) => !settings.sfwOnly || isPoseSfw(p))
      const safeCostumes = allCostumes.filter((c) => !settings.sfwOnly || isCostumeSfw(c))
      if (!safePoses.length || !safeCostumes.length || !allPortraits.length) {
        notify('素材不足，无法抽取练习组合', 'error')
        return
      }
      const p = safePoses[Math.floor(Math.random() * safePoses.length)]
      const c = safeCostumes[Math.floor(Math.random() * safeCostumes.length)]
      const pt = allPortraits[Math.floor(Math.random() * allPortraits.length)]

      const cx = (window.innerWidth / 2 - 120) / 1
      await addImageAsset(
        {
          kind: 'refboard-asset',
          label: p.姿势名称 || '姿势参考',
          src: poseFullRelative(p, poseUseDepth),
          thumbSrc: poseThumbRelative(p, poseUseDepth),
          poseMeta: { id: p.id, thumb: p.缩略图, full: p.原图, useDepth: poseUseDepth },
          sourceKey: `pose:${p.id}`,
        },
        { x: -320, y: 0 }
      )
      await addImageAsset(
        {
          kind: 'refboard-asset',
          label: c.服装名称 || '服装参考',
          src: c.原图 || c.预览图 || c.缩略图,
          thumbSrc: c.缩略图,
          sourceKey: `costume:${c.id}`,
        },
        { x: 0, y: 0 }
      )
      await addImageAsset(
        {
          kind: 'refboard-asset',
          label: pt.标题 || pt.发型名称,
          src: pt.原图,
          thumbSrc: pt.缩略图,
          naturalWidth: pt.宽,
          naturalHeight: pt.高,
          sourceKey: `portrait:${pt.id}`,
        },
        { x: 320, y: 0 }
      )
      void cx
      notify('已随机抽取「姿势 + 服装 + 人像」练习组合！', 'success')
    } catch {
      notify('随机抽取失败，请检查网络或本地图库', 'error')
    }
  }

  const startDragAsset = (e: React.DragEvent, payload: DragAssetPayload) => {
    e.dataTransfer.setData('application/x-refboard-asset', JSON.stringify(payload))
    e.dataTransfer.effectAllowed = 'copy'
  }

  const onGridScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 240) {
      setVisibleCount((v) => v + PAGE_SIZE)
    }
  }

  if (!open) return null

  const selectClass =
    'rounded-lg border border-zinc-700/80 bg-zinc-800/90 px-2 py-1 text-[11px] text-zinc-200 outline-none focus:border-amber-400 cursor-pointer'

  return (
    <>
      {/* Mobile backdrop */}
      <div className="fixed inset-0 z-20 bg-black/55 md:hidden" onClick={onClose} />

      <aside className="fixed bottom-0 left-0 right-0 z-30 flex h-[84vh] flex-col rounded-t-3xl md:rounded-none border-t border-zinc-700/80 bg-zinc-900/98 shadow-2xl backdrop-blur-md md:relative md:inset-auto md:h-full md:w-[340px] md:shrink-0 md:border-t-0 md:border-r lg:w-[376px] safe-bottom">
        {/* Mobile sheet drag indicator */}
        <div className="flex justify-center pt-2 pb-0.5 md:hidden">
          <div className="h-1 w-10 rounded-full bg-zinc-600/80" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-3 py-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-sm font-semibold text-zinc-100">素材库</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                tabIsOffline || activeSource === 'local'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : activeSource === 'lan'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {tabIsOffline ? '本机离线' : activeSource === 'local' ? '离线' : activeSource === 'lan' ? '局域网' : '在线'}
            </span>
            {settings.sfwOnly && (
              <span className="hidden sm:flex items-center gap-0.5 rounded-full bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400" title="安全模式已开启">
                <ShieldCheck className="h-3 w-3 text-emerald-400" />
                SFW
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            {tab !== 'local' && (
              <button
                className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium cursor-pointer ${
                  multiMode
                    ? 'bg-amber-500 text-zinc-950'
                    : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                }`}
                title="连选多张后一键添加到画布"
                onClick={() => {
                  setMultiMode((m) => !m)
                  setMultiSelected([])
                }}
              >
                <Check className="h-3.5 w-3.5" />
                <span>连选</span>
              </button>
            )}
            <button
              className="flex h-7 items-center gap-1 rounded-lg bg-emerald-500/15 px-2 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
              title="管理手机/本机离线图库包"
              onClick={onOpenOffline}
            >
              <HardDrive className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">离线包</span>
            </button>
            <button
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 cursor-pointer"
              title="随机抽一组「姿势 + 服装 + 人像」放到画板"
              onClick={() => void handleRandomPractice()}
            >
              <Dices className="h-3.5 w-3.5" />
            </button>
            <button
              className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
              title="导入本地图片"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void addLocalFiles(e.target.files)
                e.target.value = ''
              }}
            />
            <button
              className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
              onClick={onClose}
              title="收起素材库"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-zinc-800 px-1.5 pt-1.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`flex-1 rounded-t-lg px-1 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                tab === t.id
                  ? 'bg-zinc-800 text-amber-300 border-b-2 border-amber-400'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Search & Filters */}
        <div className="flex flex-col gap-2 border-b border-zinc-800/80 px-2.5 py-2">
          {tab !== 'local' && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索中文 / 英文标签 / 分类..."
                className="w-full rounded-lg border border-zinc-700/80 bg-zinc-950/70 py-1.5 pl-8 pr-7 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-400"
              />
              {query && (
                <button
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                  onClick={() => setQuery('')}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {tab === 'character' && (
            <div className="flex flex-wrap gap-1.5">
              <select className={selectClass} value={charCat} onChange={(e) => setCharCat(e.target.value)}>
                {charCats.map((c) => <option key={c} value={c}>{c === '全部' ? '全部分类' : c}</option>)}
              </select>
              <select className={selectClass} value={charStyle} onChange={(e) => setCharStyle(e.target.value)}>
                {['全部', '写实', '二次元'].map((s) => <option key={s} value={s}>{s === '全部' ? '全部画风' : s}</option>)}
              </select>
              <select className={selectClass} value={charGender} onChange={(e) => setCharGender(e.target.value)}>
                {['全部', '女', '男'].map((g) => <option key={g} value={g}>{g === '全部' ? '全部性别' : g}</option>)}
              </select>
              <span className="ml-auto self-center text-[10px] text-zinc-500">{filteredCharacters.length} 条</span>
            </div>
          )}

          {tab === 'pose' && (
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap gap-1.5">
                <select className={selectClass} value={poseSys} onChange={(e) => { setPoseSys(e.target.value); setPoseCat('全部') }}>
                  {poseSystems.map((s) => <option key={s} value={s}>{s === '全部' ? '全部体系' : s}</option>)}
                </select>
                <select className={selectClass} value={poseCat} onChange={(e) => setPoseCat(e.target.value)}>
                  {poseCats.map((c) => <option key={c} value={c}>{c === '全部' ? '全部分类' : c}</option>)}
                </select>
                <select className={selectClass} value={poseAngle} onChange={(e) => setPoseAngle(e.target.value)}>
                  {['全部', ...POSE_ANGLE_ORDER].map((a) => <option key={a} value={a}>{a === '全部' ? '全部视角' : a}</option>)}
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] cursor-pointer ${
                    poseUseDepth
                      ? 'border-violet-400/70 bg-violet-500/20 text-violet-200'
                      : 'border-zinc-700 bg-zinc-800 text-zinc-300'
                  }`}
                  onClick={() => setPoseUseDepth((d) => !d)}
                >
                  <Layers className="h-3 w-3" />
                  {poseUseDepth ? 'Depth 深度图' : '素体白模'}
                </button>
                <button
                  className={`rounded-md border px-2 py-0.5 text-[11px] cursor-pointer ${
                    poseGrouped ? 'border-amber-400/60 bg-amber-500/15 text-amber-300' : 'border-zinc-700 bg-zinc-800 text-zinc-300'
                  }`}
                  onClick={() => setPoseGrouped((g) => !g)}
                >
                  {poseGrouped ? '按组浏览' : '逐张浏览'}
                </button>
                <span className="ml-auto text-[10px] text-zinc-500">
                  {poseGrouped ? `${filteredPoseGroups.length} 组` : `${filteredPosesRaw.length} 张`}
                </span>
              </div>
            </div>
          )}

          {tab === 'costume' && (
            <div className="flex flex-wrap gap-1.5">
              <select
                className={selectClass}
                value={costumeTier}
                onChange={(e) => {
                  setCostumeTier(e.target.value as '全部' | '现实' | '二次元')
                  setCostumeCat('全部')
                }}
              >
                <option value="全部">全部风格</option>
                <option value="现实">现实穿搭</option>
                <option value="二次元">二次元</option>
              </select>
              <select
                className={selectClass}
                value={costumeSource}
                onChange={(e) => {
                  setCostumeSource(e.target.value)
                  setCostumeCat('全部')
                }}
              >
                {['全部', 'ギア写实', 'Shisei历代', 'ギア动漫', 'CharaDB'].map((s) => (
                  <option key={s} value={s}>{s === '全部' ? '全部来源' : s}</option>
                ))}
              </select>
              <select className={selectClass} value={costumeCat} onChange={(e) => setCostumeCat(e.target.value)}>
                {costumeCats.map((c) => <option key={c} value={c}>{c === '全部' ? '全部分类' : c}</option>)}
              </select>
              <span className="ml-auto self-center text-[10px] text-zinc-500">{filteredCostumes.length} 套</span>
            </div>
          )}

          {tab === 'portrait' && (
            <div className="flex flex-wrap gap-1.5">
              <select className={selectClass} value={portraitZone} onChange={(e) => setPortraitZone(e.target.value)}>
                {['全部', '正脸参考', '造型氛围'].map((z) => <option key={z} value={z}>{z === '全部' ? '全部分区' : z}</option>)}
              </select>
              <select className={selectClass} value={portraitLen} onChange={(e) => { setPortraitLen(e.target.value); setPortraitHair('全部') }}>
                {['全部', '短发', '中发', '中长发', '长发'].map((l) => <option key={l} value={l}>{l === '全部' ? '全部发长' : l}</option>)}
              </select>
              <select className={`${selectClass} max-w-[120px]`} value={portraitHair} onChange={(e) => setPortraitHair(e.target.value)}>
                {portraitHairs.map((h) => <option key={h} value={h}>{h === '全部' ? '全部发型' : h}</option>)}
              </select>
              <button
                className={`rounded-md border px-2 py-0.5 text-[11px] cursor-pointer ${
                  portraitPick === '精选' ? 'border-amber-400/70 bg-amber-500/20 text-amber-300' : 'border-zinc-700 bg-zinc-800 text-zinc-300'
                }`}
                onClick={() => setPortraitPick((p) => (p === '精选' ? '全部' : '精选'))}
              >
                <Sparkles className="inline h-3 w-3 mr-0.5" />精选
              </button>
              <span className="ml-auto self-center text-[10px] text-zinc-500">{filteredPortraits.length} 位</span>
            </div>
          )}

          {tab === 'local' && (
            <div className="flex gap-1">
              {[
                { id: 'fav', label: `收藏 (${favorites.length})` },
                { id: 'uploads', label: `导入 (${uploads.length})` },
                { id: 'folders', label: `文件夹 (${serverStatus.customFolders.length})` },
              ].map((s) => (
                <button
                  key={s.id}
                  className={`flex-1 rounded-lg py-1 text-[11px] font-medium cursor-pointer ${
                    localSub === s.id ? 'bg-amber-500/20 text-amber-300' : 'bg-zinc-800/70 text-zinc-400 hover:text-zinc-200'
                  }`}
                  onClick={() => setLocalSub(s.id as 'fav' | 'uploads' | 'folders')}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Content Grid */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-2 slim-scroll" onScroll={onGridScroll}>
          {loading && (
            <div className="flex h-40 flex-col items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
              <span>正在加载图库索引...</span>
            </div>
          )}

          {!loading && error && (
            <div className="m-2 flex flex-col gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
              <span>{error}</span>
              <button
                className="self-start rounded-lg border border-rose-400/50 bg-rose-500/20 px-2.5 py-1 text-[11px] text-rose-100 hover:bg-rose-500/30 cursor-pointer"
                onClick={() => {
                  clearGalleryCache()
                  setError('')
                  if (tab === 'character') setCharacters(null)
                  else if (tab === 'pose') setPoses(null)
                  else if (tab === 'costume') setCostumes(null)
                  else if (tab === 'portrait') setPortraits(null)
                }}
              >
                重新加载
              </button>
            </div>
          )}

          {/* Characters */}
          {!loading && !error && tab === 'character' && (
            <div className="grid grid-cols-2 gap-2">
              {filteredCharacters.slice(0, visibleCount).map((c) => {
                const payload: DragAssetPayload = {
                  kind: 'refboard-asset',
                  label: c.标题 || c.姓名,
                  src: c.原图,
                  thumbSrc: c.缩略图,
                  naturalWidth: c.宽,
                  naturalHeight: c.高,
                  palette: c.色卡,
                  sourceKey: `character:${c.id}`,
                }
                const starred = isFavorite(`character:${c.id}`)
                return (
                  <div
                    key={c.id}
                    draggable
                    onDragStart={(e) => startDragAsset(e, payload)}
                    className="group relative overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 transition hover:border-amber-400/70"
                  >
                    <button
                      className="relative block w-full aspect-[3/2] overflow-hidden cursor-pointer"
                      onClick={() =>
                        multiMode
                          ? toggleMultiPick(`character:${c.id}`, payload)
                          : setLightbox({ tab: 'character', item: c })
                      }
                    >
                      <img
                        src={resolveAssetUrl(c.缩略图, settings, serverStatus)}
                        alt={c.标题}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                      {multiMode && (() => {
                        const idx = multiSelected.findIndex((x) => x.key === `character:${c.id}`)
                        return (
                          <span
                            className={`absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold ${
                              idx >= 0 ? 'border-zinc-950 bg-amber-400 text-zinc-950' : 'border-white/70 bg-black/45 text-transparent'
                            }`}
                          >
                            {idx >= 0 ? idx + 1 : ''}
                          </span>
                        )
                      })()}
                    </button>
                    <div className="flex items-center justify-between gap-1 px-1.5 py-1">
                      <span className="truncate text-[10px] text-zinc-300">{c.标题 || c.姓名}</span>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          className="rounded p-0.5 text-zinc-400 hover:text-amber-300 cursor-pointer"
                          onClick={() =>
                            toggleFavorite({
                              key: `character:${c.id}`,
                              tab: 'character',
                              id: c.id,
                              title: c.标题 || c.姓名,
                              subtitle: `${c.分类} · ${c.画风}`,
                              thumb: c.缩略图,
                              full: c.原图,
                              palette: c.色卡,
                            })
                          }
                        >
                          <Star className={`h-3 w-3 ${starred ? 'fill-amber-400 text-amber-400' : ''}`} />
                        </button>
                        <button
                          className="rounded bg-amber-500/20 p-0.5 text-amber-300 hover:bg-amber-500 hover:text-zinc-950 cursor-pointer"
                          title="添加到画板"
                          onClick={() => void addImageAsset(payload)}
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Poses */}
          {!loading && !error && tab === 'pose' && (
            <div className="grid grid-cols-3 gap-1.5">
              {(poseGrouped
                ? filteredPoseGroups.slice(0, visibleCount).map((g) => ({
                    key: g.key,
                    item: g.angles['正面'] || g.items[0],
                    group: g as PoseGroup | undefined,
                    badge: g.items.length > 1 ? `${g.items.length}视角` : g.items[0]?.角度,
                  }))
                : filteredPosesRaw.slice(0, visibleCount).map((p) => ({
                    key: p.id,
                    item: p,
                    group: undefined as PoseGroup | undefined,
                    badge: p.角度,
                  }))
              ).map(({ key, item: p, group, badge }) => {
                const thumbRel = poseThumbRelative(p, poseUseDepth)
                const fullRel = poseFullRelative(p, poseUseDepth)
                const payload: DragAssetPayload = {
                  kind: 'refboard-asset',
                  label: p.姿势名称 || p.id,
                  src: fullRel,
                  thumbSrc: thumbRel,
                  poseMeta: { id: p.id, thumb: p.缩略图, full: p.原图, useDepth: poseUseDepth },
                  sourceKey: `pose:${p.id}`,
                }
                const starred = isFavorite(`pose:${p.id}`)
                return (
                  <div
                    key={key}
                    draggable
                    onDragStart={(e) => startDragAsset(e, payload)}
                    className="group relative overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 hover:border-amber-400/70"
                  >
                    <button
                      className="relative block w-full aspect-[3/4] overflow-hidden cursor-pointer"
                      onClick={() =>
                        multiMode
                          ? toggleMultiPick(`pose:${p.id}`, payload)
                          : setLightbox({ tab: 'pose', item: p, group, useDepth: poseUseDepth })
                      }
                    >
                      <img
                        src={resolveAssetUrl(thumbRel, settings, serverStatus)}
                        alt={p.姿势名称}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                      {badge && (
                        <span className="absolute top-1 left-1 rounded bg-black/65 px-1 py-0.5 text-[9px] text-zinc-200">
                          {badge}
                        </span>
                      )}
                      {multiMode && (() => {
                        const idx = multiSelected.findIndex((x) => x.key === `pose:${p.id}`)
                        return (
                          <span
                            className={`absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold ${
                              idx >= 0 ? 'border-zinc-950 bg-amber-400 text-zinc-950' : 'border-white/70 bg-black/45 text-transparent'
                            }`}
                          >
                            {idx >= 0 ? idx + 1 : ''}
                          </span>
                        )
                      })()}
                    </button>
                    <div className="flex items-center justify-between px-1 py-0.5">
                      <span className="truncate text-[9px] text-zinc-400">{p.姿势名称}</span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          className="text-zinc-500 hover:text-amber-300 cursor-pointer"
                          onClick={() =>
                            toggleFavorite({
                              key: `pose:${p.id}`,
                              tab: 'pose',
                              id: p.id,
                              title: p.姿势名称,
                              subtitle: `${p.体系} · ${p.角度}`,
                              thumb: thumbRel,
                              full: fullRel,
                              poseMeta: payload.poseMeta,
                            })
                          }
                        >
                          <Star className={`h-2.5 w-2.5 ${starred ? 'fill-amber-400 text-amber-400' : ''}`} />
                        </button>
                        <button
                          className="rounded bg-amber-500/20 p-0.5 text-amber-300 hover:bg-amber-500 hover:text-zinc-950 cursor-pointer"
                          onClick={() => void addImageAsset(payload)}
                        >
                          <Plus className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Costumes */}
          {!loading && !error && tab === 'costume' && (
            <div className="grid grid-cols-3 gap-1.5">
              {filteredCostumes.slice(0, visibleCount).map((c) => {
                const srcRel = c.原图 || c.预览图 || c.缩略图
                const payload: DragAssetPayload = {
                  kind: 'refboard-asset',
                  label: c.服装名称 || c.id,
                  src: srcRel,
                  thumbSrc: c.缩略图,
                  sourceKey: `costume:${c.id}`,
                }
                const starred = isFavorite(`costume:${c.id}`)
                return (
                  <div
                    key={c.id}
                    draggable
                    onDragStart={(e) => startDragAsset(e, payload)}
                    className="group relative overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 hover:border-amber-400/70"
                  >
                    <button
                      className="relative block w-full aspect-[3/4] overflow-hidden cursor-pointer"
                      onClick={() =>
                        multiMode
                          ? toggleMultiPick(`costume:${c.id}`, payload)
                          : setLightbox({ tab: 'costume', item: c })
                      }
                    >
                      <img
                        src={resolveAssetUrl(c.缩略图, settings, serverStatus)}
                        alt={c.服装名称}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                      {c.一级分类 === '二次元' && (
                        <span className="absolute top-1 left-1 rounded bg-sky-500/80 px-1 text-[9px] text-white">
                          二次元
                        </span>
                      )}
                      {multiMode && (() => {
                        const idx = multiSelected.findIndex((x) => x.key === `costume:${c.id}`)
                        return (
                          <span
                            className={`absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold ${
                              idx >= 0 ? 'border-zinc-950 bg-amber-400 text-zinc-950' : 'border-white/70 bg-black/45 text-transparent'
                            }`}
                          >
                            {idx >= 0 ? idx + 1 : ''}
                          </span>
                        )
                      })()}
                    </button>
                    <div className="flex items-center justify-between px-1 py-0.5">
                      <span className="truncate text-[9px] text-zinc-400">{c.服装名称}</span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          className="text-zinc-500 hover:text-amber-300 cursor-pointer"
                          onClick={() =>
                            toggleFavorite({
                              key: `costume:${c.id}`,
                              tab: 'costume',
                              id: c.id,
                              title: c.服装名称,
                              subtitle: `${costumeSourceLabel(c)} · ${c.分类}`,
                              thumb: c.缩略图,
                              full: srcRel,
                            })
                          }
                        >
                          <Star className={`h-2.5 w-2.5 ${starred ? 'fill-amber-400 text-amber-400' : ''}`} />
                        </button>
                        <button
                          className="rounded bg-amber-500/20 p-0.5 text-amber-300 hover:bg-amber-500 hover:text-zinc-950 cursor-pointer"
                          onClick={() => void addImageAsset(payload)}
                        >
                          <Plus className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Portraits */}
          {!loading && !error && tab === 'portrait' && (
            <div className="grid grid-cols-3 gap-1.5">
              {filteredPortraits.slice(0, visibleCount).map((p) => {
                const payload: DragAssetPayload = {
                  kind: 'refboard-asset',
                  label: p.标题 || p.发型名称,
                  src: p.原图,
                  thumbSrc: p.缩略图,
                  naturalWidth: p.宽,
                  naturalHeight: p.高,
                  sourceKey: `portrait:${p.id}`,
                }
                const starred = isFavorite(`portrait:${p.id}`)
                return (
                  <div
                    key={p.id}
                    draggable
                    onDragStart={(e) => startDragAsset(e, payload)}
                    className="group relative overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 hover:border-amber-400/70"
                  >
                    <button
                      className="relative block w-full aspect-[4/5] overflow-hidden cursor-pointer"
                      onClick={() =>
                        multiMode
                          ? toggleMultiPick(`portrait:${p.id}`, payload)
                          : setLightbox({ tab: 'portrait', item: p })
                      }
                    >
                      <img
                        src={resolveAssetUrl(p.缩略图, settings, serverStatus)}
                        alt={p.标题}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                      {multiMode && (() => {
                        const idx = multiSelected.findIndex((x) => x.key === `portrait:${p.id}`)
                        return (
                          <span
                            className={`absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold ${
                              idx >= 0 ? 'border-zinc-950 bg-amber-400 text-zinc-950' : 'border-white/70 bg-black/45 text-transparent'
                            }`}
                          >
                            {idx >= 0 ? idx + 1 : ''}
                          </span>
                        )
                      })()}
                    </button>
                    <div className="flex items-center justify-between px-1 py-0.5">
                      <span className="truncate text-[9px] text-zinc-400">{p.发型名称}</span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          className="text-zinc-500 hover:text-amber-300 cursor-pointer"
                          onClick={() =>
                            toggleFavorite({
                              key: `portrait:${p.id}`,
                              tab: 'portrait',
                              id: p.id,
                              title: p.标题 || p.发型名称,
                              subtitle: `${p.分区} · ${p.发长}`,
                              thumb: p.缩略图,
                              full: p.原图,
                            })
                          }
                        >
                          <Star className={`h-2.5 w-2.5 ${starred ? 'fill-amber-400 text-amber-400' : ''}`} />
                        </button>
                        <button
                          className="rounded bg-amber-500/20 p-0.5 text-amber-300 hover:bg-amber-500 hover:text-zinc-950 cursor-pointer"
                          onClick={() => void addImageAsset(payload)}
                        >
                          <Plus className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Favorites / Local */}
          {tab === 'local' && localSub === 'fav' && (
            favorites.length === 0 ? (
              <div className="flex h-40 flex-col items-center justify-center gap-2 text-center text-xs text-zinc-500">
                <Star className="h-6 w-6 text-zinc-600" />
                <p>还没有收藏的素材<br />点击任意卡片上的星标即可收藏</p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {favorites.map((fav) => {
                  const payload: DragAssetPayload = {
                    kind: 'refboard-asset',
                    label: fav.title,
                    src: fav.full,
                    thumbSrc: fav.thumb,
                    palette: fav.palette,
                    poseMeta: fav.poseMeta,
                    sourceKey: fav.key,
                  }
                  return (
                    <div
                      key={fav.key}
                      draggable
                      onDragStart={(e) => startDragAsset(e, payload)}
                      className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950"
                    >
                      <button
                        className="block w-full aspect-[3/4] overflow-hidden cursor-pointer"
                        onClick={() => void addImageAsset(payload)}
                        title="点击添加到画板"
                      >
                        <img
                          src={resolveAssetUrl(fav.thumb, settings, serverStatus)}
                          alt={fav.title}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </button>
                      <div className="flex items-center justify-between px-1 py-0.5">
                        <span className="truncate text-[9px] text-zinc-300">{fav.title}</span>
                        <button
                          className="text-amber-400 cursor-pointer"
                          title="取消收藏"
                          onClick={() => toggleFavorite(fav)}
                        >
                          <Star className="h-2.5 w-2.5 fill-amber-400" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          )}

          {tab === 'local' && localSub === 'uploads' && (
            uploads.length === 0 ? (
              <div className="flex h-40 flex-col items-center justify-center gap-2 text-center text-xs text-zinc-500">
                <Upload className="h-6 w-6 text-zinc-600" />
                <p>还没有导入本地图片<br />点右上角上传按钮，或直接粘贴截图到画布</p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {uploads.map((up) => {
                  const url = uploadUrls[up.blobId]
                  if (!url) return null
                  const payload: DragAssetPayload = {
                    kind: 'refboard-asset',
                    label: up.name,
                    src: url,
                    naturalWidth: up.width,
                    naturalHeight: up.height,
                  }
                  return (
                    <div
                      key={up.id}
                      draggable
                      onDragStart={(e) => startDragAsset(e, payload)}
                      className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950"
                    >
                      <button
                        className="block w-full aspect-square overflow-hidden cursor-pointer"
                        onClick={() => void addImageAsset(payload)}
                      >
                        <img src={url} alt={up.name} className="h-full w-full object-cover" />
                      </button>
                      <div className="flex items-center justify-between px-1 py-0.5">
                        <span className="truncate text-[9px] text-zinc-300">{up.name}</span>
                        <button
                          className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                          onClick={() => void deleteUpload(up)}
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          )}

          {tab === 'local' && localSub === 'folders' && (
            folderLoading ? (
              <div className="flex h-40 items-center justify-center text-xs text-zinc-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />正在扫描本地文件夹...
              </div>
            ) : folderImages.length === 0 ? (
              <div className="flex h-40 flex-col items-center justify-center gap-2 px-4 text-center text-xs text-zinc-500">
                <FolderOpen className="h-6 w-6 text-zinc-600" />
                <p>暂无挂载的本地参考文件夹。<br />请在右上角「设置 → 个人参考文件夹」中添加（Windows 桌面版支持）。</p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {folderImages.slice(0, visibleCount).map((f) => {
                  const payload: DragAssetPayload = {
                    kind: 'refboard-asset',
                    label: f.name,
                    src: f.url,
                    thumbSrc: f.url,
                  }
                  return (
                    <div
                      key={f.id}
                      draggable
                      onDragStart={(e) => startDragAsset(e, payload)}
                      className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950"
                    >
                      <button
                        className="block w-full aspect-square overflow-hidden cursor-pointer"
                        onClick={() => void addImageAsset(payload)}
                      >
                        <img src={f.url} alt={f.name} loading="lazy" className="h-full w-full object-cover" />
                      </button>
                      <div className="px-1 py-0.5 text-[9px] text-zinc-400 truncate">{f.name}</div>
                    </div>
                  )
                })}
              </div>
            )
          )}
        </div>

        {/* Multi-select sticky bottom bar */}
        {multiMode && (
          <div className="flex items-center justify-between gap-2 border-t border-zinc-700/80 bg-zinc-950/95 px-3 py-2.5">
            <button
              className="rounded-lg px-2.5 py-1.5 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
              onClick={() => {
                setMultiSelected([])
                setMultiMode(false)
              }}
            >
              取消
            </button>
            <button
              disabled={multiSelected.length === 0}
              className="flex-1 rounded-xl bg-amber-500 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-40 cursor-pointer"
              onClick={() => void handleCommitMultiPick()}
            >
              添加已选 {multiSelected.length} 张到画布
            </button>
          </div>
        )}
      </aside>

      <AssetLightbox target={lightbox} onClose={() => setLightbox(null)} onChangeTarget={setLightbox} />
    </>
  )
}
