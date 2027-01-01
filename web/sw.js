/** Offline support: each version caches its whole app shell on install and serves only that, so files of two versions never mix. */
const VERSION = '__BUILD__'
const CACHE = `learner-${VERSION}`
const SHELL = [
  './',
  'index.html',
  'style.css',
  'app.js',
  'engine.js',
  'text.js',
  'learner.wasm',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
]

/** A request that skips the browser's own cache, which may still hold the previous version's files. */
function freshRequest(path) {
  return new Request(path, { cache: 'reload' })
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    await cache.addAll(SHELL.map(freshRequest))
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

/** Serve from this version's cache; anything else comes from the network. */
async function respond(request) {
  const cache = await caches.open(CACHE)
  const cached = await cache.match(request, { ignoreSearch: true })
  if (cached) {
    return cached
  }
  try {
    return await fetch(request)
  } catch {
    return (await cache.match('./')) ?? Response.error()
  }
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) {
    return
  }
  event.respondWith(respond(event.request))
})
