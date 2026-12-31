/** Offline support: the app shell is cached on install and served cache-first, refreshed in the background. */
const VERSION = '__BUILD__'
const CACHE = `learner-${VERSION}`
const SHELL = [
  './',
  'index.html',
  'style.css',
  'app.js',
  'engine.js',
  'learner.wasm',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    await cache.addAll(SHELL)
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((key) => key.startsWith('learner-') && key !== CACHE).map((key) => caches.delete(key)))
    await self.clients.claim()
  })())
})

/** Serve from cache at once, and refresh the cached copy from the network for next time. */
async function respond(request) {
  const cache = await caches.open(CACHE)
  const cached = await cache.match(request, { ignoreSearch: true })
  const network = (async () => {
    try {
      const response = await fetch(request)
      if (response.ok) {
        await cache.put(request, response.clone())
      }
      return response
    } catch {
      return null
    }
  })()
  if (cached) {
    return cached
  }
  const fresh = await network
  if (fresh) {
    return fresh
  }
  return (await cache.match('./')) ?? Response.error()
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) {
    return
  }
  event.respondWith(respond(event.request))
})
