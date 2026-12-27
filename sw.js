const CACHE_NAME = 'my-godsaeng-v1';
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/icon.svg',
  './assets/hero-godsaeng-bright.jpg',
  './css/tokens.css',
  './css/layout.css',
  './css/views.css',
  './js/data/tracks.js',
  './js/data/mockRankings.js',
  './js/data/mockCommunity.js',
  './js/core/dateUtils.js',
  './js/core/firebase.js',
  './js/core/store.js',
  './js/core/auth.js',
  './js/core/timerEngine.js',
  './js/views/landingView.js',
  './js/views/onboardingView.js',
  './js/views/timerView.js',
  './js/views/plannerView.js',
  './js/views/rankingView.js',
  './js/views/communityView.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
