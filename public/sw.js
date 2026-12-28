const SHELL_CACHE = 'nekoref-shell-v2'
const THUMB_CACHE = 'nekoref-thumbs-v1'
const MAX_THUMBS = 400

const SHELL_ASSETS = ['/', '/index.html', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => undefined)
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== SHELL_CACHE && k !== THUMB_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  )
  self.clients.claim()
})

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName)
  const keys = await cache.keys()
  if (keys.length > maxEntries) {
    const removeCount = keys.length - maxEntries
    for (let i = 0; i < removeCount; i++) {
      await cache.delete(keys[i])
    }
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  const url = new URL(req.url)
  if (url.pathname.startsWith('/api/')) return

  // Cache thumbnails on-demand (both local /gallery-assets/thumbs and remote thumbs)
  const isThumb =
    url.pathname.includes('/thumbs/') ||
    (url.origin !== self.location.origin && /\.(webp|jpe?g|png)$/i.test(url.pathname) && url.pathname.includes('thumb'))

  if (isThumb) {
    event.respondWith(
      caches.open(THUMB_CACHE).then(async (cache) => {
        const cached = await cache.match(req)
        if (cached) return cached
        try {
          const res = await fetch(req)
          if (res.ok || res.type === 'opaque') {
            cache.put(req, res.clone())
            trimCache(THUMB_CACHE, MAX_THUMBS)
          }
          return res
        } catch {
          return cached || Response.error()
        }
      })
    )
    return
  }

  // Same-origin navigation / app shell: network first, fallback to cache
  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') {
      event.respondWith(
        fetch(req)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(SHELL_CACHE).then((c) => c.put('/index.html', copy))
            }
            return res
          })
          .catch(() => caches.match('/index.html'))
      )
      return
    }
    if (url.pathname.startsWith('/assets/') || url.pathname === '/icon-192.png' || url.pathname === '/icon-512.png' || url.pathname === '/manifest.webmanifest') {
      event.respondWith(
        caches.match(req).then((cached) => {
          if (cached) return cached
          return fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(SHELL_CACHE).then((c) => c.put(req, copy))
            }
            return res
          })
        })
      )
    }
  }
})
