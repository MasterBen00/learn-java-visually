import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [
    vue(),
    {
      name: 'java-lesson-offline',
      apply: 'build',
      writeBundle({ dir }) {
        if (!dir) throw new Error('An output directory is required for the offline cache.')
        const files = readdirSync(dir, { recursive: true, withFileTypes: true })
          .filter(file => file.isFile() && !['sw.js', '_headers'].includes(file.name))
          .map(file => join(file.parentPath, file.name).slice(dir.length + 1).replaceAll('\\', '/'))
          .sort()
        const version = createHash('sha256')
        for (const file of files) version.update(file).update(readFileSync(join(dir, file)))
        const cache = 'java-lessons-' + version.digest('hex').slice(0, 16)
        writeFileSync(join(dir, 'sw.js'), `
const cacheName = ${JSON.stringify(cache)};
const shell = ${JSON.stringify(files.map(file => file === 'index.html' ? '/' : '/' + file))};
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(shell.map(path => new Request(path, { cache: 'reload' })))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('java-lessons-') && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = url.pathname;
  if (event.request.mode === 'navigate') {
    // Single-page app: every page is index.html. Network first so updates show up, cache when offline.
    event.respondWith(fetch(event.request).catch(async () =>
      (await caches.open(cacheName).then(cache => cache.match('/'))) || Response.error()));
    return;
  }
  if (!shell.includes(path)) return;
  event.respondWith(caches.open(cacheName).then(async cache =>
    (await cache.match(path)) || fetch(event.request)));
});
`)
      },
    },
  ],
})
