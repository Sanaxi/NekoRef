const zlib = require('node:zlib')
const fs = require('node:fs')
const path = require('node:path')

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let j = 0; j < 8; j++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
    }
  }
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crcBuf])
}

function generateIcon(size, outPath) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  const r = Math.round(size * 0.21)
  const border = Math.max(2, Math.round(size * 0.02))

  function inRoundedRect(x, y, x0, y0, w, h, rad) {
    const cx = Math.max(x0 + rad, Math.min(x, x0 + w - rad))
    const cy = Math.max(y0 + rad, Math.min(y, y0 + h - rad))
    const dx = x - cx
    const dy = y - cy
    return dx * dx + dy * dy <= rad * rad
  }

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1)
    raw[rowStart] = 0
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4
      let R = 0, G = 0, B = 0, A = 0

      if (inRoundedRect(x, y, 0, 0, size, size, r)) {
        R = 18; G = 18; B = 21; A = 255
        if (!inRoundedRect(x, y, border, border, size - border * 2, size - border * 2, r - border)) {
          R = 56; G = 56; B = 68
        }

        // Back card (amber accent)
        const c1x = size * 0.34, c1y = size * 0.44
        const dx1 = x - c1x, dy1 = y - c1y
        const cos1 = Math.cos(0.11), sin1 = Math.sin(0.11)
        const rx1 = dx1 * cos1 - dy1 * sin1
        const ry1 = dx1 * sin1 + dy1 * cos1
        const cw1 = size * 0.32, ch1 = size * 0.42
        if (Math.abs(rx1) <= cw1 / 2 && Math.abs(ry1) <= ch1 / 2) {
          R = 37; G = 37; B = 45
          if (Math.abs(rx1) >= cw1 / 2 - border * 1.6 || Math.abs(ry1) >= ch1 / 2 - border * 1.6) {
            R = 245; G = 158; B = 11
          } else if ((rx1 + size * 0.04) ** 2 + (ry1 + size * 0.07) ** 2 <= (size * 0.045) ** 2) {
            R = 245; G = 158; B = 11
          }
        }

        // Front card (sky accent + color swatches)
        const c2x = size * 0.64, c2y = size * 0.56
        const dx2 = x - c2x, dy2 = y - c2y
        const cos2 = Math.cos(-0.12), sin2 = Math.sin(-0.12)
        const rx2 = dx2 * cos2 - dy2 * sin2
        const ry2 = dx2 * sin2 + dy2 * cos2
        const cw2 = size * 0.34, ch2 = size * 0.44
        if (Math.abs(rx2) <= cw2 / 2 && Math.abs(ry2) <= ch2 / 2) {
          R = 30; G = 30; B = 38
          if (Math.abs(rx2) >= cw2 / 2 - border * 1.6 || Math.abs(ry2) >= ch2 / 2 - border * 1.6) {
            R = 56; G = 189; B = 248
          } else if (ry2 > -size * 0.04 && ry2 < size * 0.025) {
            if (rx2 > -size * 0.11 && rx2 < -size * 0.045) { R = 245; G = 158; B = 11 }
            else if (rx2 > -size * 0.032 && rx2 < size * 0.032) { R = 251; G = 113; B = 133 }
            else if (rx2 > size * 0.045 && rx2 < size * 0.11) { R = 56; G = 189; B = 248 }
          } else if (ry2 > -size * 0.12 && ry2 < -size * 0.085 && rx2 > -size * 0.11 && rx2 < size * 0.09) {
            R = 148; G = 163; B = 184
          }
        }
      }

      raw[idx] = R
      raw[idx + 1] = G
      raw[idx + 2] = B
      raw[idx + 3] = A
    }
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const png = Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, png)
}

generateIcon(192, path.resolve(__dirname, '..', 'public', 'icon-192.png'))
generateIcon(512, path.resolve(__dirname, '..', 'public', 'icon-512.png'))
console.log('Generated public/icon-192.png and public/icon-512.png')
