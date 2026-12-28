const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'])
const ONLINE_GALLERY_ORIGIN = 'https://ai-pose-gallery.anhao.app'
const ONLINE_ALLOWED_PREFIXES = ['data/', 'thumbs/', 'img/']
const GDRIVE_SCRIPT_PREFIX = 'https://script.google.com/macros/s/'
const BLOB_ID_REGEX = /^[a-zA-Z0-9_-]{3,80}$/

function readJsonBody(req, maxBytes = 35 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > maxBytes) {
        reject(new Error('Payload too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf-8')))
      } catch {
        reject(new Error('Invalid JSON'))
      }
    })
    req.on('error', reject)
  })
}

function getLanIps() {
  const ips = []
  const nets = os.networkInterfaces()
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address)
      }
    }
  }
  const rank = (ip) => {
    if (ip.startsWith('192.168.')) return 0
    if (ip.startsWith('10.')) return 1
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return 2
    if (ip.startsWith('198.18.') || ip.startsWith('169.254.')) return 9
    return 5
  }
  return ips.sort((a, b) => rank(a) - rank(b))
}

function isValidLibraryDir(dir) {
  if (!dir) return false
  try {
    return (
      fs.existsSync(path.join(dir, 'data', 'pose-zh.json')) &&
      fs.existsSync(path.join(dir, 'thumbs'))
    )
  } catch {
    return false
  }
}

function safeResolve(rootDir, relPath) {
  if (!rootDir) return null
  const cleanRoot = path.resolve(rootDir)
  const cleanRel = relPath.replace(/^\/+/, '')
  const target = path.resolve(cleanRoot, cleanRel)
  if (target !== cleanRoot && !target.startsWith(cleanRoot + path.sep)) {
    return null
  }
  return target
}

function scanImagesRecursive(rootDir, folderIndex, folderName, maxCount = 600) {
  const results = []
  const cleanRoot = path.resolve(rootDir)
  if (!fs.existsSync(cleanRoot)) return results

  function walk(dir) {
    if (results.length >= maxCount) return
    let entries = []
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (results.length >= maxCount) return
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
        walk(fullPath)
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase()
        if (!IMAGE_EXTS.has(ext)) continue
        const rel = path.relative(cleanRoot, fullPath).split(path.sep).join('/')
        let size = 0
        try {
          size = fs.statSync(fullPath).size
        } catch {
          // ignore
        }
        results.push({
          name: entry.name,
          folderName,
          url: `/custom-assets/${folderIndex}/${encodeURI(rel)}`,
          size,
        })
      }
    }
  }

  walk(cleanRoot)
  return results
}

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
}

function sendJson(res, status, obj) {
  setCors(res)
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(obj))
}

function serveFile(res, filePath, cacheHeader) {
  if (!filePath || !fs.existsSync(filePath)) {
    res.statusCode = 404
    res.end('Not Found')
    return false
  }
  const stat = fs.statSync(filePath)
  if (stat.isDirectory()) {
    res.statusCode = 403
    res.end('Forbidden')
    return false
  }
  const ext = path.extname(filePath).toLowerCase()
  setCors(res)
  res.statusCode = 200
  res.setHeader('Content-Type', MIME_MAP[ext] || 'application/octet-stream')
  res.setHeader('Content-Length', String(stat.size))
  res.setHeader('Cache-Control', cacheHeader || (ext === '.json' || ext === '.html' ? 'no-cache' : 'public, max-age=86400'))
  fs.createReadStream(filePath).pipe(res)
  return true
}

function createLanServer(options) {
  const {
    distDir,
    boardsFilePath,
    syncDir: syncDirOpt,
    getLibraryPath,
    getCustomFolders,
    mode = 'electron',
    preferredPort = 4789,
    fetcher = globalThis.fetch,
  } = options

  const syncDir = syncDirOpt || path.join(path.dirname(boardsFilePath || path.join(process.cwd(), '.vite', 'boards.json')), 'lan-sync')
  const syncStatePath = path.join(syncDir, 'state.json')
  const syncBlobsDir = path.join(syncDir, 'blobs')

  let activePort = preferredPort

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === 'OPTIONS') {
        setCors(res)
        res.statusCode = 204
        res.end()
        return
      }

      const rawUrl = (req.url || '/').split('?')[0]
      let pathname = '/'
      try {
        pathname = decodeURIComponent(rawUrl)
      } catch {
        res.statusCode = 400
        res.end('Bad Request')
        return
      }

      if (pathname === '/api/status') {
        const libPath = getLibraryPath() || ''
        const hasLocalLibrary = isValidLibraryDir(libPath)
        const folders = (getCustomFolders() || []).map((p, index) => ({
          index,
          name: path.basename(p) || p,
          path: p,
        }))
        sendJson(res, 200, {
          ok: true,
          mode,
          port: activePort,
          lanIps: getLanIps(),
          hasLocalLibrary,
          hasOnlineProxy: true,
          libraryPath: hasLocalLibrary ? libPath : '',
          customFolders: folders,
        })
        return
      }

      if (pathname.startsWith('/online-proxy/')) {
        const rel = pathname.slice('/online-proxy/'.length)
        const normalized = rel.replace(/^\/+/, '')
        if (
          !normalized ||
          normalized.includes('\\') ||
          normalized.split('/').some((seg) => seg === '..' || seg === '.') ||
          !ONLINE_ALLOWED_PREFIXES.some((p) => normalized.startsWith(p))
        ) {
          res.statusCode = 403
          res.end('Forbidden')
          return
        }
        try {
          const upstreamUrl = `${ONLINE_GALLERY_ORIGIN}/${normalized}`
          const upstream = await fetcher(upstreamUrl, {
            method: 'GET',
            headers: {
              'User-Agent': 'NekoRef/1.0',
              Accept: normalized.endsWith('.json') ? 'application/json' : 'image/*,*/*',
            },
          })
          setCors(res)
          res.statusCode = upstream.status
          const ct = upstream.headers.get('content-type')
          if (ct) res.setHeader('Content-Type', ct)
          res.setHeader(
            'Cache-Control',
            normalized.endsWith('.json') ? 'no-cache' : 'public, max-age=86400'
          )
          const arrBuf = await upstream.arrayBuffer()
          const buf = Buffer.from(arrBuf)
          res.setHeader('Content-Length', String(buf.length))
          res.end(buf)
        } catch (err) {
          setCors(res)
          sendJson(res, 502, {
            ok: false,
            error: err instanceof Error ? err.message : 'Upstream fetch failed',
          })
        }
        return
      }

      // Two-way LAN sync state (boards + favorites + upload metadata)
      if (pathname === '/api/sync/state') {
        if (req.method === 'GET') {
          if (fs.existsSync(syncStatePath)) {
            try {
              const raw = JSON.parse(fs.readFileSync(syncStatePath, 'utf-8'))
              sendJson(res, 200, {
                ok: true,
                boards: Array.isArray(raw.boards) ? raw.boards : [],
                favorites: Array.isArray(raw.favorites) ? raw.favorites : [],
                uploads: Array.isArray(raw.uploads) ? raw.uploads : [],
                updatedAt: Number(raw.updatedAt) || 0,
              })
            } catch {
              sendJson(res, 200, { ok: true, boards: [], favorites: [], uploads: [], updatedAt: 0 })
            }
          } else {
            sendJson(res, 200, { ok: true, boards: [], favorites: [], uploads: [], updatedAt: 0 })
          }
          return
        }
        if (req.method === 'POST') {
          try {
            const parsed = await readJsonBody(req, 35 * 1024 * 1024)
            fs.mkdirSync(syncDir, { recursive: true })
            const state = {
              boards: Array.isArray(parsed.boards) ? parsed.boards : [],
              favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
              uploads: Array.isArray(parsed.uploads) ? parsed.uploads : [],
              updatedAt: Number(parsed.updatedAt) || Date.now(),
            }
            fs.writeFileSync(syncStatePath, JSON.stringify(state), 'utf-8')
            sendJson(res, 200, { ok: true, updatedAt: state.updatedAt })
          } catch (err) {
            sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : 'Invalid state payload' })
          }
          return
        }
      }

      if (pathname === '/api/sync/blobs' && req.method === 'GET') {
        let blobIds = []
        if (fs.existsSync(syncBlobsDir)) {
          blobIds = fs
            .readdirSync(syncBlobsDir)
            .filter((f) => f.endsWith('.bin'))
            .map((f) => f.slice(0, -4))
            .filter((id) => BLOB_ID_REGEX.test(id))
        }
        sendJson(res, 200, { ok: true, blobIds })
        return
      }

      if (pathname.startsWith('/api/sync/blob/')) {
        const blobId = pathname.slice('/api/sync/blob/'.length)
        if (!BLOB_ID_REGEX.test(blobId)) {
          sendJson(res, 400, { ok: false, error: 'Invalid blobId' })
          return
        }
        const binPath = path.join(syncBlobsDir, `${blobId}.bin`)
        const metaPath = path.join(syncBlobsDir, `${blobId}.meta.json`)
        if (req.method === 'GET') {
          if (!fs.existsSync(binPath)) {
            sendJson(res, 404, { ok: false, error: 'Blob not found' })
            return
          }
          let mimeType = 'application/octet-stream'
          if (fs.existsSync(metaPath)) {
            try {
              const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'))
              if (meta.mimeType) mimeType = String(meta.mimeType)
            } catch {
              // ignore
            }
          }
          const stat = fs.statSync(binPath)
          setCors(res)
          res.statusCode = 200
          res.setHeader('Content-Type', mimeType)
          res.setHeader('Content-Length', String(stat.size))
          res.setHeader('Cache-Control', 'no-cache')
          fs.createReadStream(binPath).pipe(res)
          return
        }
        if (req.method === 'POST') {
          try {
            const parsed = await readJsonBody(req, 35 * 1024 * 1024)
            if (!parsed || typeof parsed.base64 !== 'string' || !parsed.base64) {
              sendJson(res, 400, { ok: false, error: 'Missing base64 data' })
              return
            }
            const buf = Buffer.from(parsed.base64, 'base64')
            fs.mkdirSync(syncBlobsDir, { recursive: true })
            fs.writeFileSync(binPath, buf)
            fs.writeFileSync(
              metaPath,
              JSON.stringify({
                blobId,
                name: String(parsed.name || blobId),
                mimeType: String(parsed.mimeType || 'image/png'),
                size: buf.length,
                updatedAt: Date.now(),
              }),
              'utf-8'
            )
            sendJson(res, 200, { ok: true, blobId, size: buf.length })
          } catch (err) {
            sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : 'Upload failed' })
          }
          return
        }
      }

      // Whitelisted CORS proxy strictly for Google Apps Script Web App URLs
      if (pathname === '/api/gdrive-proxy' && req.method === 'POST') {
        try {
          const body = await readJsonBody(req, 35 * 1024 * 1024)
          const targetUrl = String(body?.url || '').trim()
          if (!targetUrl.startsWith(GDRIVE_SCRIPT_PREFIX)) {
            sendJson(res, 403, { ok: false, error: 'Only https://script.google.com/macros/s/* URLs are allowed' })
            return
          }
          const upstream = await fetcher(targetUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(body?.payload || {}),
            redirect: 'follow',
          })
          const text = await upstream.text()
          setCors(res)
          res.statusCode = upstream.status
          res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json; charset=utf-8')
          res.end(text)
        } catch (err) {
          sendJson(res, 502, { ok: false, error: err instanceof Error ? err.message : 'Google Drive proxy failed' })
        }
        return
      }

      if (pathname === '/api/boards') {
        if (req.method === 'GET') {
          if (boardsFilePath && fs.existsSync(boardsFilePath)) {
            setCors(res)
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.end(fs.readFileSync(boardsFilePath, 'utf-8'))
          } else {
            sendJson(res, 200, { boards: [] })
          }
          return
        }
        if (req.method === 'POST') {
          let body = ''
          req.on('data', (chunk) => {
            body += chunk
            if (body.length > 50 * 1024 * 1024) {
              req.destroy()
            }
          })
          req.on('end', () => {
            try {
              const parsed = JSON.parse(body)
              if (boardsFilePath) {
                fs.mkdirSync(path.dirname(boardsFilePath), { recursive: true })
                fs.writeFileSync(boardsFilePath, JSON.stringify(parsed), 'utf-8')
              }
              sendJson(res, 200, {
                ok: true,
                count: Array.isArray(parsed.boards) ? parsed.boards.length : 0,
              })
            } catch {
              sendJson(res, 400, { ok: false, error: 'Invalid JSON payload' })
            }
          })
          return
        }
      }

      const folderListMatch = pathname.match(/^\/api\/custom-folders\/(\d+)\/files$/)
      if (folderListMatch) {
        const idx = Number(folderListMatch[1])
        const folders = getCustomFolders() || []
        const folderPath = folders[idx]
        if (!folderPath) {
          sendJson(res, 404, { ok: false, files: [] })
          return
        }
        const files = scanImagesRecursive(folderPath, idx, path.basename(folderPath) || folderPath)
        sendJson(res, 200, { ok: true, files })
        return
      }

      if (pathname.startsWith('/gallery-assets/')) {
        const libPath = getLibraryPath() || ''
        if (!libPath) {
          res.statusCode = 404
          res.end('Local library not configured')
          return
        }
        const rel = pathname.slice('/gallery-assets/'.length)
        if (rel.includes('..')) {
          const check = safeResolve(libPath, rel)
          if (!check) {
            res.statusCode = 403
            res.end('Forbidden')
            return
          }
        }
        const target = safeResolve(libPath, rel)
        if (!target) {
          res.statusCode = 403
          res.end('Forbidden')
          return
        }
        serveFile(res, target)
        return
      }

      const customAssetMatch = pathname.match(/^\/custom-assets\/(\d+)\/(.*)$/)
      if (customAssetMatch) {
        const idx = Number(customAssetMatch[1])
        const rel = customAssetMatch[2]
        const folders = getCustomFolders() || []
        const folderPath = folders[idx]
        if (!folderPath) {
          res.statusCode = 404
          res.end('Folder not found')
          return
        }
        const target = safeResolve(folderPath, rel)
        if (!target) {
          res.statusCode = 403
          res.end('Forbidden')
          return
        }
        serveFile(res, target)
        return
      }

      // Static dist/ assets + SPA fallback
      if (distDir && fs.existsSync(distDir)) {
        const rel = pathname === '/' ? 'index.html' : pathname.slice(1)
        const candidate = safeResolve(distDir, rel)
        if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          serveFile(res, candidate)
          return
        }
        const fallback = path.join(distDir, 'index.html')
        if (fs.existsSync(fallback)) {
          serveFile(res, fallback, 'no-cache')
          return
        }
      }

      res.statusCode = 404
      res.end('Not Found')
    } catch {
      res.statusCode = 500
      res.end('Internal Server Error')
    }
  })

  function listen() {
    return new Promise((resolve, reject) => {
      const tryListen = (port) => {
        const onErr = (err) => {
          server.removeListener('listening', onOk)
          if (err.code === 'EADDRINUSE' && port !== 0) {
            tryListen(0)
          } else {
            reject(err)
          }
        }
        const onOk = () => {
          server.removeListener('error', onErr)
          const addr = server.address()
          activePort = typeof addr === 'object' && addr ? addr.port : port
          resolve(activePort)
        }
        server.once('error', onErr)
        server.once('listening', onOk)
        server.listen(port, '0.0.0.0')
      }
      tryListen(preferredPort)
    })
  }

  return {
    server,
    listen,
    getPort: () => activePort,
    getLanIps,
    isValidLibraryDir,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}

module.exports = { createLanServer, isValidLibraryDir, getLanIps }
