import React, { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Layers, Plus, Star, X } from 'lucide-react'
import type { CharacterCardItem, CostumeItem, GalleryTab, PortraitItem, PoseGroup, PoseItem } from '../../types/gallery'
import { useBoard } from '../../store/boardStore'
import { poseFullRelative, poseThumbRelative, resolveAssetUrl } from '../../lib/assetResolver'
import { costumeSourceLabel, POSE_ANGLE_ORDER, selectCostumeView } from '../../lib/galleryLoader'

export type LightboxTarget =
  | { tab: 'character'; item: CharacterCardItem }
  | { tab: 'pose'; item: PoseItem; group?: PoseGroup; useDepth: boolean }
  | { tab: 'costume'; item: CostumeItem }
  | { tab: 'portrait'; item: PortraitItem }
  | null

interface AssetLightboxProps {
  target: LightboxTarget
  onClose: () => void
  onChangeTarget: (next: LightboxTarget) => void
}

export const AssetLightbox: React.FC<AssetLightboxProps> = ({ target, onClose, onChangeTarget }) => {
  const { settings, serverStatus, addImageAsset, toggleFavorite, isFavorite, addSwatches, notify } = useBoard()
  const [angleIdx, setAngleIdx] = useState(0)

  if (!target) return null

  const getMainInfo = () => {
    if (target.tab === 'character') {
      const c = target.item
      return {
        key: `character:${c.id}`,
        title: c.标题 || c.姓名,
        subtitle: `${c.分类} · ${c.画风} · ${c.性别} · ${c.发型}`,
        thumb: c.缩略图,
        full: c.原图,
        w: c.宽,
        h: c.高,
        tags: c.标签 || [],
        palette: c.色卡 || [],
        desc: c.穿搭摘要,
      }
    }
    if (target.tab === 'pose') {
      const p = target.item
      return {
        key: `pose:${p.id}`,
        title: p.姿势名称 || p.id,
        subtitle: `${p.体系} · ${p.分类} · ${p.角度 || '标准'}`,
        thumb: poseThumbRelative(p, target.useDepth),
        full: poseFullRelative(p, target.useDepth),
        w: 0,
        h: 0,
        tags: [p.体系, p.分类, p.角度].filter(Boolean),
        palette: [],
        desc: `编号：${p.姿势编号 || p.id}`,
        poseMeta: { id: p.id, thumb: p.缩略图, full: p.原图, useDepth: target.useDepth },
      }
    }
    if (target.tab === 'costume') {
      const c = selectCostumeView(target.item)
      return {
        key: `costume:${c.id}`,
        title: c.服装名称 || c.id,
        subtitle: `${costumeSourceLabel(c)} · ${c.分类}${c.来源 ? ` · ${c.来源}` : ''}`,
        thumb: c.缩略图,
        full: c.原图 || c.预览图 || c.缩略图,
        w: 0,
        h: 0,
        tags: c.标签 || [],
        palette: [],
        desc: c.关键词,
      }
    }
    const p = target.item
    return {
      key: `portrait:${p.id}`,
      title: p.标题 || p.发型名称,
      subtitle: `${p.分区} · ${p.发长} · ${p.发型名称}`,
      thumb: p.缩略图,
      full: p.原图,
      w: p.宽,
      h: p.高,
      tags: [p.分区, p.发长, p.发型名称, p.精选 ? '精选' : '', p.热门 ? '热门' : ''].filter(Boolean),
      palette: [],
      desc: '',
    }
  }

  const info = getMainInfo()
  const starred = isFavorite(info.key)
  const resolvedFull = resolveAssetUrl(info.full, settings, serverStatus)

  const handleAdd = async () => {
    await addImageAsset({
      kind: 'refboard-asset',
      label: info.title,
      src: info.full,
      thumbSrc: info.thumb,
      naturalWidth: info.w,
      naturalHeight: info.h,
      palette: info.palette.length > 0 ? info.palette : undefined,
      poseMeta: info.poseMeta,
      sourceKey: info.key,
    })
    onClose()
  }

  const handleFav = () => {
    toggleFavorite({
      key: info.key,
      tab: target.tab,
      id: target.item.id,
      title: info.title,
      subtitle: info.subtitle,
      thumb: info.thumb,
      full: info.full,
      palette: info.palette.length > 0 ? info.palette : undefined,
      poseMeta: info.poseMeta,
    })
  }

  const poseAngles = target.tab === 'pose' && target.group ? target.group.items : []
  const costumeViews = target.tab === 'costume' && target.item.views ? target.item.views : []

  const stepAngle = (dir: number) => {
    if (poseAngles.length <= 1 || target.tab !== 'pose') return
    const cur = poseAngles.findIndex((i) => i.id === target.item.id)
    const nextIdx = (cur + dir + poseAngles.length) % poseAngles.length
    setAngleIdx(nextIdx)
    onChangeTarget({ ...target, item: poseAngles[nextIdx] })
  }
  void angleIdx

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-zinc-700/80 bg-zinc-900 shadow-2xl md:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Image viewer */}
        <div className="relative flex min-h-[42vh] flex-1 items-center justify-center bg-zinc-950 p-3 sm:min-h-[60vh]">
          <img
            src={resolvedFull}
            alt={info.title}
            className="max-h-[72vh] max-w-full rounded object-contain select-none"
          />

          {poseAngles.length > 1 && (
            <>
              <button
                className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-zinc-900/80 p-2 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                onClick={() => stepAngle(-1)}
                title="上一视角"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-zinc-900/80 p-2 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                onClick={() => stepAngle(1)}
                title="下一视角"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}
        </div>

        {/* Metadata sidebar */}
        <div className="flex w-full shrink-0 flex-col gap-3 overflow-y-auto border-t border-zinc-800 p-4 slim-scroll md:w-72 md:border-t-0 md:border-l">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-zinc-100 leading-snug">{info.title}</h3>
              <p className="mt-1 text-xs text-zinc-400">{info.subtitle}</p>
            </div>
            <button
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
              onClick={onClose}
              title="关闭"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {target.tab === 'pose' && (
            <div className="flex flex-col gap-2">
              <button
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  target.useDepth
                    ? 'border-violet-400/70 bg-violet-500/20 text-violet-200'
                    : 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                }`}
                onClick={() => onChangeTarget({ ...target, useDepth: !target.useDepth })}
              >
                <Layers className="h-3.5 w-3.5" />
                {target.useDepth ? '当前：Depth 深度图（点此切白模）' : '当前：素体白模（点此切深度图）'}
              </button>

              {poseAngles.length > 1 && (
                <div>
                  <p className="mb-1.5 text-[11px] text-zinc-400">多角度切换</p>
                  <div className="flex flex-wrap gap-1.5">
                    {[...poseAngles]
                      .sort((a, b) => POSE_ANGLE_ORDER.indexOf(a.角度) - POSE_ANGLE_ORDER.indexOf(b.角度))
                      .map((ang) => (
                        <button
                          key={ang.id}
                          className={`rounded-md px-2.5 py-1 text-xs cursor-pointer ${
                            ang.id === target.item.id
                              ? 'bg-amber-500 text-zinc-950 font-medium'
                              : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                          }`}
                          onClick={() => onChangeTarget({ ...target, item: ang })}
                        >
                          {ang.角度 || ang.id}
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {costumeViews.length > 1 && target.tab === 'costume' && (
            <div>
              <p className="mb-1.5 text-[11px] text-zinc-400">服装视角</p>
              <div className="flex flex-wrap gap-1.5">
                {costumeViews.map((v) => (
                  <button
                    key={v.id}
                    className={`rounded-md px-2.5 py-1 text-xs cursor-pointer ${
                      (target.item.selectedView || 'front') === v.id
                        ? 'bg-amber-500 text-zinc-950 font-medium'
                        : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                    }`}
                    onClick={() =>
                      onChangeTarget({
                        ...target,
                        item: selectCostumeView(target.item, v.id),
                      })
                    }
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {info.palette.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-[11px] text-zinc-400">角色官方色卡</p>
                <button
                  className="text-[11px] text-amber-400 hover:text-amber-300 cursor-pointer"
                  onClick={() => {
                    addSwatches(info.palette)
                    notify('已将色卡加入当前画板', 'success')
                  }}
                >
                  全部加入画板
                </button>
              </div>
              <div className="flex gap-1.5">
                {info.palette.map((hex) => (
                  <button
                    key={hex}
                    className="flex h-8 flex-1 items-end justify-center rounded-md border border-white/15 pb-0.5 text-[9px] font-mono text-white drop-shadow cursor-pointer"
                    style={{ backgroundColor: hex }}
                    title={`点击复制 ${hex}`}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(hex)
                        notify(`已复制 ${hex}`, 'success')
                      } catch {
                        notify(hex, 'info')
                      }
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {info.desc && (
            <div className="rounded-lg bg-zinc-800/60 p-2.5 text-xs leading-relaxed text-zinc-300">
              {info.desc}
            </div>
          )}

          {info.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {info.tags.slice(0, 14).map((t) => (
                <span key={t} className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300">
                  {t}
                </span>
              ))}
            </div>
          )}

          <div className="mt-auto flex flex-col gap-2 pt-2">
            <button
              className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-amber-400 active:bg-amber-600 cursor-pointer"
              onClick={() => void handleAdd()}
            >
              <Plus className="h-4 w-4" />
              添加到参考画布
            </button>
            <button
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-medium cursor-pointer ${
                starred
                  ? 'border-amber-400/70 bg-amber-500/15 text-amber-300'
                  : 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
              }`}
              onClick={handleFav}
            >
              <Star className={`h-3.5 w-3.5 ${starred ? 'fill-amber-300' : ''}`} />
              {starred ? '已收藏（点击取消）' : '收藏素材'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
