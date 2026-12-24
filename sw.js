// 논리 미궁 서비스 워커: 앱으로 설치할 수 있게 하고, 연결이 끊겼을 때 저장해 둔 화면을 연다.
// 페이지는 항상 네트워크를 먼저 써서 새 버전을 바로 받는다. 글꼴·로그인처럼 다른 주소로 가는 요청은 건드리지 않는다.
// 5.0부터 화면이 css/·js/ 파일로 나뉘었다. 이 파일들은 주소에 ?v=버전이 붙어 있어서, 저장해 둔 것을 먼저 쓴다.
const CACHE = 'logicmaze-v5';
const SHELL = ['./', './favicon.svg', './favicon-32.png', './apple-touch-icon.png', './icon-192.png', './icon-512.png', './manifest.webmanifest'];

// index.html이 부르는 css/js 파일 (주소에 ?v=가 붙은 것만)
function assetsOf(html) {
  const list = [];
  const re = /(?:src|href)="((?:css|js)\/[^"?]+\?v=[^"]+)"/g;
  let m;
  while ((m = re.exec(html))) list.push(new URL(m[1], self.registration.scope).href);
  return list;
}

// 지금 index.html이 부르지 않는 옛 버전 파일을 지운다
async function pruneAssets(cache, html) {
  const keep = new Set(assetsOf(html));
  const keys = await cache.keys();
  await Promise.all(keys.filter(req => /\?v=/.test(req.url) && !keep.has(req.url)).map(req => cache.delete(req)));
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
    const page = await cache.match('./');
    if (page) await cache.addAll(assetsOf(await page.text()));
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)));
    const cache = await caches.open(CACHE), page = await cache.match('./');
    if (page) await pruneAssets(cache, await page.text());
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          // 정상 응답만 저장한다. 없는 주소의 404 화면이 연결이 끊겼을 때 여는 화면이 되면 안 된다.
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then(cache => cache.put('./', copy));
          }
          return res;
        })
        .catch(() => caches.match('./')),
    );
    return;
  }
  event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    // 버전이 붙은 css/js는 받아 오는 대로 저장해 두었다가 연결이 끊겨도 쓴다
    if (res.ok && res.type === 'basic' && /\/(css|js)\/.+\?v=/.test(req.url)) {
      const copy = res.clone();
      caches.open(CACHE).then(cache => cache.put(req, copy));
    }
    return res;
  })));
});
