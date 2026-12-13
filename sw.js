// 오프라인 동작과 업데이트.
// - 설치할 때 앱 파일을 모두 받아 VERSION 이름의 캐시에 넣는다.
// - 요청은 캐시에서 먼저 응답한다(같은 버전 파일끼리만 섞이도록).
// - 배포할 때 VERSION(js/version.js와 같은 값)을 올리면 브라우저가 sw.js가 바뀐 걸 보고
//   새 캐시를 받는다. 앱은 '새 버전이 있어요' 배너를 띄우고, 누르면 바로 적용한다.
//   앱을 새로 열었을 때 기다리는 새 버전이 있으면 자동으로 적용한다.
const VERSION = '2026.12.13-3';
const CACHE = `diet-app-${VERSION}`;
const ASSETS = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'data/foods.json',
  'data/menus.json',
  'js/app.js',
  'js/ask.js',
  'js/calc.js',
  'js/date.js',
  'js/ics.js',
  'js/meals.js',
  'js/menu-data.js',
  'js/sync.js',
  'js/nutrition.js',
  'js/plan.js',
  'js/goal.js',
  'js/exercise.js',
  'js/schedule.js',
  'js/sources.js',
  'js/store.js',
  'js/telegram-config.js',
  'js/version.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // HTTP 캐시를 거치지 않고 새로 받는다 (GitHub Pages는 10분 캐시)
      cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))),
    ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('diet-app-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // 앱 안의 어떤 주소로 열어도 index.html
    event.respondWith(caches.match('index.html', { cacheName: CACHE }).then((r) => r || fetch(req)));
    return;
  }
  event.respondWith(
    caches.match(req, { cacheName: CACHE, ignoreSearch: true }).then(
      (r) =>
        r ||
        fetch(req).then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
