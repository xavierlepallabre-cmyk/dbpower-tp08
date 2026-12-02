// DBPower TP08 — fonctionnement hors ligne (tablette).
// Changer VERSION à chaque mise à jour pour que les tablettes récupèrent les nouveaux fichiers.
const VERSION = 'tp08-v1.3';
const FICHIERS = ['./', './index.html', './tp08.js', './acquisition.js', './manifest.webmanifest',
  './assets/logo-tiin.png', './assets/logo-tocqueville.png', './assets/icon-192.png', './assets/icon-512.png',
  './assets/icon-maskable-512.png', './assets/apple-touch-icon.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(cles => Promise.all(cles.filter(c => c !== VERSION).map(c => caches.delete(c))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // jamais le banc
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then(r => r || fetch(e.request)));
});
