/* =========================================================
   AgroGestão — Service Worker (offline-first)
   ========================================================= */
'use strict';

const VERSION = 'agrogestao-v1.1.0';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './assets/css/app.css',
  './assets/js/core.js',
  './assets/js/charts.js',
  './assets/js/parser.js',
  './assets/js/seed.js',
  './assets/js/views/dashboard.js',
  './assets/js/views/lavouras.js',
  './assets/js/views/operacoes.js',
  './assets/js/views/compras.js',
  './assets/js/views/estoque.js',
  './assets/js/views/colheita.js',
  './assets/js/views/financeiro.js',
  './assets/js/views/relatorios.js',
  './assets/js/views/config.js',
  './assets/js/app.js',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png'
];

const NEVER_CACHE = [
  'generativelanguage.googleapis.com',
  'aistudio.google.com',
  'supabase.co'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(VERSION).then(function (cache) {
      return Promise.all(SHELL.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function () {
          return null;
        });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== VERSION) return caches.delete(key);
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try { url = new URL(request.url); } catch (e) { return; }

  if (NEVER_CACHE.some(function (host) { return url.hostname.indexOf(host) > -1; })) {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then(function (response) {
        const copy = response.clone();
        caches.open(VERSION).then(function (cache) { cache.put(request, copy); }).catch(function () {});
        return response;
      }).catch(function () {
        return caches.match(request).then(function (cached) {
          return cached || caches.match('./index.html') || caches.match('./');
        }).then(function (cached) {
          return cached || new Response(
            '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>AgroGestão offline</title><body style="font-family:sans-serif;padding:32px"><h1>AgroGestão</h1><p>O app ainda não foi armazenado neste dispositivo. Conecte-se à internet e abra o endereço uma vez para habilitar o modo offline.</p></body></html>',
            { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        });
      })
    );
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then(function (cached) {
        const network = fetch(request).then(function (response) {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(VERSION).then(function (cache) { cache.put(request, copy); }).catch(function () {});
          }
          return response;
        }).catch(function () { return cached; });
        return cached || network;
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(function (cached) {
      const network = fetch(request).then(function (response) {
        if (response && (response.status === 200 || response.type === 'opaque')) {
          const copy = response.clone();
          caches.open(VERSION).then(function (cache) { cache.put(request, copy); }).catch(function () {});
        }
        return response;
      }).catch(function () { return cached; });
      return cached || network;
    })
  );
});

self.addEventListener('message', function (event) {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
