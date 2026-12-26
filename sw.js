/* GUNCHIM 검침앱 Service Worker
 * - 외부 도메인(Firebase RTDB·Auth, Google 로그인, CDN, 폰트) 요청은 절대 가로채지 않는다.
 * - 같은 오리진의 HTML(index.html)과 식단표(menu-latest.png, menu-meta.json)는
 *   네트워크 우선 → 앱 업데이트·매주 바뀌는 식단이 항상 최신으로 뜨고, 오프라인일 때만 캐시 폴백.
 * - 아이콘·매니페스트 같은 정적 자원은 캐시 우선(백그라운드 갱신).
 * 캐시 이름을 바꾸면 예전 캐시는 activate에서 자동 삭제된다.
 */
const CACHE_NAME = 'gunchim-pwa-v14';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
];

const SCOPE_PATH = new URL(self.registration.scope).pathname; // 보통 '/GUNCHIM/'

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // 하나라도 실패하면 install이 죽으므로 개별적으로 담는다.
      await Promise.all(
        CORE_ASSETS.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => {}))
      );
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

// 최신을 우선해야 하는 대상인지 판별
function isNetworkFirst(request, url) {
  if (request.mode === 'navigate') return true;
  if (/\.html?$/i.test(url.pathname)) return true;
  if (/\/menu-latest\.png$/i.test(url.pathname)) return true;
  if (/\/menu-meta\.json$/i.test(url.pathname)) return true;
  return false;
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request, { cache: 'no-store' });
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (err) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const offline = (await cache.match(SCOPE_PATH + 'index.html', { ignoreSearch: true })) ||
        (await cache.match('./index.html', { ignoreSearch: true })) ||
        (await cache.match(SCOPE_PATH, { ignoreSearch: true }));
      if (offline) return offline;
    }
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) {
    // 캐시를 먼저 주고, 백그라운드에서 조용히 갱신
    fetch(request)
      .then((response) => {
        if (response && response.ok) cache.put(request, response.clone()).catch(() => {});
      })
      .catch(() => {});
    return cached;
  }
  const response = await fetch(request);
  if (response && response.ok) cache.put(request, response.clone()).catch(() => {});
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch (e) {
    return;
  }

  // 1) 외부 도메인은 손대지 않고 브라우저 기본 동작에 맡긴다 (respondWith 미호출)
  if (url.origin !== self.location.origin) return;

  // 2) 이 앱 범위(/GUNCHIM/) 밖의 같은 오리진 요청도 그대로 통과
  if (!url.pathname.startsWith(SCOPE_PATH)) return;

  // 3) 범위 조회(Range) 요청은 중간 개입 시 영상·이미지 재생이 깨질 수 있어 통과
  if (request.headers.has('range')) return;

  if (isNetworkFirst(request, url)) {
    event.respondWith(networkFirst(request));
  } else {
    event.respondWith(cacheFirst(request));
  }
});

/* ---- 📱 폰 푸시 알림 (계획 알람 5분 전·10초 전) ----
 * Worker 크론이 발송 시각에 보낸다. 앱이 닫혀 있어도 이 핸들러가 알림을 띄운다. */
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || '⏰ 검침 알림';
  const options = {
    body: data.body || '',
    icon: './icon-192.png',
    badge: './icon-192.png',
    tag: data.tag || 'plan-alarm',
    requireInteraction: true,
    renotify: true,
    vibrate: [600, 150, 600, 150, 900],
    timestamp: Date.now(),
    data: { url: data.url || './' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        if (client.url.includes(SCOPE_PATH) && 'focus' in client) {
          await client.focus();
          return;
        }
      }
      await self.clients.openWindow(new URL(target, self.registration.scope).href);
    })()
  );
});
