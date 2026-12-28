import React from 'react'
import { X } from 'lucide-react'
import { useBoard } from '../../store/boardStore'

export const SwatchBar: React.FC = () => {
  const { activeBoard, removeSwatch, clearSwatches, notify } = useBoard()
  if (activeBoard.swatches.length === 0) return null

  const copyHex = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex)
      notify(`已复制色值 ${hex}`, 'success')
    } catch {
      notify(`色值：${hex}`, 'info')
    }
  }

  return (
    <div className="absolute top-3 right-3 z-20 flex max-w-[340px] flex-wrap items-center gap-1.5 rounded-xl border border-zinc-700/80 bg-zinc-900/90 px-2 py-1.5 shadow-xl backdrop-blur-md">
      {activeBoard.swatches.map((hex) => (
        <div key={hex} className="group relative flex items-center">
          <button
            className="h-6 w-6 rounded-md border border-white/25 shadow-sm transition-transform hover:scale-110 cursor-pointer"
            style={{ backgroundColor: hex }}
            title={`点击复制 ${hex}`}
            onClick={() => void copyHex(hex)}
          />
          <button
            className="absolute -top-1.5 -right-1.5 hidden h-3.5 w-3.5 items-center justify-center rounded-full bg-zinc-950 text-zinc-300 group-hover:flex cursor-pointer"
            title="移除色块"
            onClick={(e) => {
              e.stopPropagation()
              removeSwatch(hex)
            }}
          >
            <X className="h-2.5 w-2.5" />
          </button>
        </div>
      ))}
      <button
        className="ml-0.5 rounded px-1.5 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 cursor-pointer"
        onClick={clearSwatches}
        title="清空色卡"
      >
        清空
      </button>
    </div>
  )
}
