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
    getLibraryPath,
    getCustomFolders,
    mode = 'electron',
    preferredPort = 4789,
    fetcher = globalThis.fetch,
  } = options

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
