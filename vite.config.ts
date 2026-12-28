import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const MIME_MAP: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
}

function getLanIps(): string[] {
  const ips: string[] = []
  const nets = os.networkInterfaces()
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address)
      }
    }
  }
  const rank = (ip: string) => {
    if (ip.startsWith('192.168.')) return 0
    if (ip.startsWith('10.')) return 1
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return 2
    if (ip.startsWith('198.18.') || ip.startsWith('169.254.')) return 9
    return 5
  }
  return ips.sort((a, b) => rank(a) - rank(b))
}

function isValidLibraryDir(dir: string): boolean {
  return (
    fs.existsSync(path.join(dir, 'data', 'pose-zh.json')) &&
    fs.existsSync(path.join(dir, 'thumbs'))
  )
}

function localGalleryDevPlugin(): Plugin {
  const libDir = path.resolve(__dirname, 'library-data')
  const boardsFile = path.resolve(__dirname, '.vite', 'dev-boards.json')

  return {
    name: 'refboard-local-gallery-dev',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const urlObj = new URL(req.url || '/', 'http://127.0.0.1')
        const pathname = decodeURIComponent(urlObj.pathname)

        if (pathname === '/api/status') {
          const hasLocalLibrary = isValidLibraryDir(libDir)
          const port = server.config.server.port || 5173
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.end(
            JSON.stringify({
              ok: true,
              mode: 'vite-dev',
              port,
              lanIps: getLanIps(),
              hasLocalLibrary,
              hasOnlineProxy: true,
              libraryPath: hasLocalLibrary ? libDir : '',
              customFolders: [],
            })
          )
          return
        }

        if (pathname.startsWith('/online-proxy/')) {
          const rel = pathname.slice('/online-proxy/'.length)
          const normalized = rel.replace(/^\/+/, '')
          const allowed = ['data/', 'thumbs/', 'img/']
          if (
            !normalized ||
            normalized.includes('\\') ||
            normalized.split('/').some((seg) => seg === '..' || seg === '.') ||
            !allowed.some((p) => normalized.startsWith(p))
          ) {
            res.statusCode = 403
            res.end('Forbidden')
            return
          }
          fetch(`https://ai-pose-gallery.anhao.app/${normalized}`, {
            headers: {
              'User-Agent': 'NekoRef/1.0',
              Accept: normalized.endsWith('.json') ? 'application/json' : 'image/*,*/*',
            },
          })
            .then(async (upstream) => {
              res.setHeader('Access-Control-Allow-Origin', '*')
              res.statusCode = upstream.status
              const ct = upstream.headers.get('content-type')
              if (ct) res.setHeader('Content-Type', ct)
              res.setHeader(
                'Cache-Control',
                normalized.endsWith('.json') ? 'no-cache' : 'public, max-age=86400'
              )
              const buf = Buffer.from(await upstream.arrayBuffer())
              res.setHeader('Content-Length', String(buf.length))
              res.end(buf)
            })
            .catch((err) => {
              res.setHeader('Access-Control-Allow-Origin', '*')
              res.setHeader('Content-Type', 'application/json; charset=utf-8')
              res.statusCode = 502
              res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Upstream fetch failed' }))
            })
          return
        }

        if (pathname === '/api/boards') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
          if (req.method === 'OPTIONS') {
            res.statusCode = 204
            res.end()
            return
          }
          if (req.method === 'GET') {
            if (fs.existsSync(boardsFile)) {
              res.end(fs.readFileSync(boardsFile, 'utf-8'))
            } else {
              res.end(JSON.stringify({ boards: [] }))
            }
            return
          }
          if (req.method === 'POST') {
            let body = ''
            req.on('data', (chunk) => {
              body += chunk
              if (body.length > 50 * 1024 * 1024) req.destroy()
            })
            req.on('end', () => {
              try {
                fs.mkdirSync(path.dirname(boardsFile), { recursive: true })
                const parsed = JSON.parse(body)
                fs.writeFileSync(boardsFile, JSON.stringify(parsed), 'utf-8')
                res.end(JSON.stringify({ ok: true, count: Array.isArray(parsed.boards) ? parsed.boards.length : 0 }))
              } catch {
                res.statusCode = 400
                res.end(JSON.stringify({ ok: false, error: 'Invalid JSON' }))
              }
            })
            return
          }
        }

        if (pathname.startsWith('/gallery-assets/')) {
          const rel = pathname.slice('/gallery-assets/'.length).replace(/^\/+/, '')
          const resolvedRoot = path.resolve(libDir)
          const target = path.resolve(resolvedRoot, rel)
          if (!target.startsWith(resolvedRoot + path.sep)) {
            res.statusCode = 403
            res.end('Forbidden')
            return
          }
          if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
            res.statusCode = 404
            res.end('Not Found')
            return
          }
          const ext = path.extname(target).toLowerCase()
          res.setHeader('Content-Type', MIME_MAP[ext] || 'application/octet-stream')
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('Cache-Control', ext === '.json' ? 'no-cache' : 'public, max-age=86400')
          fs.createReadStream(target).pipe(res)
          return
        }

        next()
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localGalleryDevPlugin()],
  server: {
    port: 5173,
    strictPort: false,
    host: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
