function toHex(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0')
    .toUpperCase()
}

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ]
  }
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ]
}

function loadCorsImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    if (/^https?:\/\//i.test(src) && !src.startsWith(window.location.origin)) {
      img.crossOrigin = 'anonymous'
    } else if (src.startsWith('/')) {
      img.crossOrigin = 'anonymous'
    }
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('图片加载失败'))
    img.src = src
  })
}

export async function sampleColorFromImageAt(
  src: string,
  normX: number,
  normY: number
): Promise<{ hex: string; r: number; g: number; b: number }> {
  const img = await loadCorsImage(src)
  const canvas = document.createElement('canvas')
  const w = Math.max(1, img.naturalWidth || img.width)
  const h = Math.max(1, img.naturalHeight || img.height)
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('无法创建画布上下文')
  ctx.drawImage(img, 0, 0, w, h)
  const px = Math.max(0, Math.min(w - 1, Math.floor(normX * w)))
  const py = Math.max(0, Math.min(h - 1, Math.floor(normY * h)))
  const data = ctx.getImageData(px, py, 1, 1).data
  return { hex: rgbToHex(data[0], data[1], data[2]), r: data[0], g: data[1], b: data[2] }
}

function colorDist(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0]
  const dg = a[1] - b[1]
  const db = a[2] - b[2]
  return Math.sqrt(dr * dr + dg * dg + db * db)
}

export async function extractPaletteFromImage(src: string, count = 5): Promise<string[]> {
  const img = await loadCorsImage(src)
  const maxDim = 96
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
  const w = Math.max(8, Math.round((img.naturalWidth || 64) * scale))
  const h = Math.max(8, Math.round((img.naturalHeight || 64) * scale))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('无法创建画布上下文')
  ctx.drawImage(img, 0, 0, w, h)
  const { data } = ctx.getImageData(0, 0, w, h)

  // Quantize into 24-unit buckets to find dominant distinct hues
  const buckets = new Map<string, { sumR: number; sumG: number; sumB: number; n: number }>()
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3]
    if (a < 180) continue
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const key = `${r >> 5}-${g >> 5}-${b >> 5}`
    let bucket = buckets.get(key)
    if (!bucket) {
      bucket = { sumR: 0, sumG: 0, sumB: 0, n: 0 }
      buckets.set(key, bucket)
    }
    bucket.sumR += r
    bucket.sumG += g
    bucket.sumB += b
    bucket.n += 1
  }

  const ranked = Array.from(buckets.values())
    .sort((a, b) => b.n - a.n)
    .map((b) => [b.sumR / b.n, b.sumG / b.n, b.sumB / b.n] as [number, number, number])

  const picked: [number, number, number][] = []
  for (const rgb of ranked) {
    if (picked.length >= count) break
    if (picked.every((p) => colorDist(p, rgb) >= 42)) {
      picked.push(rgb)
    }
  }
  // Relax threshold if fewer than requested colors found
  if (picked.length < count) {
    for (const rgb of ranked) {
      if (picked.length >= count) break
      if (picked.every((p) => colorDist(p, rgb) >= 20)) {
        picked.push(rgb)
      }
    }
  }

  return picked.map(([r, g, b]) => rgbToHex(r, g, b))
}

export function getImageNaturalSize(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve({ width: img.naturalWidth || 400, height: img.naturalHeight || 500 })
    img.onerror = () => resolve({ width: 400, height: 500 })
    img.src = src
  })
}
