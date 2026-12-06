'use strict';
const prefix = '03-rabota-';
const cacheName = prefix + '0.7.0';
const root = new URL('./', self.location);
const assets = [
  './', './index.html', './style.css', './refresh.css', './sections.css', './personnel.css?v=0.7.0', './finance.js?v=0.7.0', './personnel.js?v=0.7.0', './sections.js?v=0.7.0', './app.js?v=0.7.0', './google-mirror.js', './google-sync.js', './manifest.webmanifest', './icon.svg',
  './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets.map(asset => new Request(new URL(asset, root), {cache:'reload'})))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const {request} = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return;
  event.respondWith((async () => {
    try {
      return await fetch(request, request.mode === 'navigate' ? {cache:'no-cache'} : undefined);
    } catch {
      const cache = await caches.open(cacheName);
      return await cache.match(request) || (request.mode === 'navigate' ? await cache.match(root.href) : null) || Response.error();
    }
  })());
});
