import React from 'react'
import { X } from 'lucide-react'

interface ShortcutsModalProps {
  open: boolean
  onClose: () => void
}

const ITEMS: { keys: string; desc: string }[] = [
  { keys: '滚轮 / 双指捏合', desc: '以鼠标/手指为中心缩放画布' },
  { keys: '中键 / 右键 / Space+拖动', desc: '平移无限画布（触屏单指背景拖动）' },
  { keys: 'Ctrl + V', desc: '直接粘贴剪贴板截图到画布' },
  { keys: '拖拽图片文件', desc: '从系统文件夹直接拖入画布' },
  { keys: 'H / V', desc: '选中图片水平 / 垂直镜像翻转' },
  { keys: 'G', desc: '选中图片切换灰度去色（看明暗）' },
  { keys: 'Alt + G', desc: '整张画板一键灰度去色' },
  { keys: 'I', desc: '开启 / 关闭吸管取色工具' },
  { keys: 'N', desc: '在画布中央添加笔记便签' },
  { keys: '双击图片', desc: '进入 / 退出无损裁剪模式' },
  { keys: '双击便签', desc: '编辑便签文字内容' },
  { keys: 'Ctrl + P', desc: '自动整齐排布所有参考图' },
  { keys: 'F', desc: '缩放到适应画布上全部内容' },
  { keys: 'Ctrl + D', desc: '复制选中对象' },
  { keys: 'Delete / Backspace', desc: '删除选中对象' },
  { keys: 'Ctrl + Z / Ctrl + Y', desc: '撤销 / 重做' },
  { keys: 'L', desc: '展开 / 收起左侧素材库' },
  { keys: 'Tab', desc: '切换 PureRef 极简悬浮模式（隐藏界面）' },
  { keys: 'Ctrl + Shift + T', desc: 'Windows 端紧急解除鼠标穿透' },
]

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-zinc-700/80 bg-zinc-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3">
          <h2 className="text-sm font-semibold text-zinc-100">快捷键与手势说明</h2>
          <button
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-4 slim-scroll">
          <div className="flex flex-col divide-y divide-zinc-800/80">
            {ITEMS.map((item) => (
              <div key={item.keys} className="flex items-center justify-between gap-3 py-2 text-xs">
                <span className="text-zinc-300">{item.desc}</span>
                <kbd className="shrink-0 rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                  {item.keys}
                </kbd>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
