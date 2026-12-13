/* 작업일지 — 인터넷이 안 될 때도 앱이 열리게 한다.

   하는 일은 하나다. 앱 화면(index.html)과 아이콘을 기기에 담아 두었다가,
   인터넷이 안 될 때 그것을 대신 내준다.

   - 인터넷이 되면 언제나 새 것을 받아 온다(받은 것으로 담아 둔 것도 바꾼다).
     그래서 사이트를 고쳐 올리면 다음에 열 때 바로 새 버전이 뜬다.
   - 4초 안에 답이 없으면 담아 둔 것을 연다. 그 뒤에 도착한 새 화면이 담아 둔 것과 다르면 열려 있는 화면에 알린다
     (화면이 "새 버전을 받아 두었습니다 — 새로고침"을 보여 준다. 저절로 새로고침하지는 않는다).
   - 서버로 보내는 것(기록 올리기, 로그인, AI, 공고)은 건드리지 않는다. 담아 두지도 않는다.
   - 다른 주소(구글 로그인, 글꼴)도 건드리지 않는다. */
var CACHE = 'worklog-shell-v1';
var SHELL = ['./', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'jobs.json'];   /* jobs.json = 받아 둔 공고 묶음(없을 수도 있다) */

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(SHELL.map(function (u) { return c.add(u).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE && k.indexOf('worklog-shell-') === 0; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request;
  if (r.method !== 'GET') return;
  var u = new URL(r.url);
  if (u.origin !== self.location.origin) return;
  var base = self.registration.scope;                       /* 예: https://…/New-repositroy/ */
  var path = u.origin + u.pathname;
  var isPage = path === base || path === base + 'index.html';
  var isShell = isPage || path === base + 'manifest.webmanifest' || path === base + 'jobs.json' || /^icon-\d+\.png$/.test(path.slice(base.length));
  if (!isShell) return;
  var key = isPage ? base : path;                           /* 물음표 뒤(?…)는 떼고 담는다 */
  /* 늦게 온 새 화면을 담아 두고 알리는 일은 답을 내준 뒤에 끝난다. 그때까지 서비스 워커가 꺼지지 않게 기다림(waitUntil)을
     처리 함수 안에서 바로 건다 — 답을 내준 뒤에 걸면 브라우저가 받지 않는다(InvalidStateError). 인터넷이 멈춰 있어도 1분이면 놓는다. */
  var finish; var netDone = new Promise(function (ok) { finish = ok; setTimeout(ok, 60000); });
  try { e.waitUntil(netDone); } catch (x) {}
  e.respondWith(new Promise(function (done) {
    var settled = false;
    var fromCache = function () {
      return caches.open(CACHE).then(function (c) { return c.match(key); });
    };
    var stale = false;                                      /* 담아 둔 화면을 먼저 내줬다(느린 인터넷) */
    var timer = setTimeout(function () {
      fromCache().then(function (hit) { if (hit && !settled) { settled = true; stale = true; done(hit); } });
    }, 4000);
    fetch(r).then(function (res) {
      clearTimeout(timer);
      if (res && res.ok) {
        var copy = res.clone(), late = (stale && isPage) ? res.clone() : null;
        var kept = caches.open(CACHE).then(function (c) {
          if (!late) return c.put(key, copy);
          /* 이전 화면을 이미 내준 뒤다. 새로 온 것이 담아 둔 것과 다르면 열려 있는 화면에 알린다 */
          return c.match(key).then(function (old) { return Promise.all([old ? old.text() : '', late.text()]); }, function () { return ['', '']; })
            .then(function (t) {
              return c.put(key, copy).then(function () {
                if (!t[0] || t[0] === t[1]) return;
                return self.clients.matchAll({ type: 'window' }).then(function (ws) { ws.forEach(function (w) { w.postMessage({ type: 'worklog-new' }); }); });
              });
            });
        });
        kept.then(finish, finish);                          /* 담아 두기(와 알리기)가 끝나면 기다림을 놓는다 */
      } else finish();
      if (!settled) { settled = true; done(res); }
    }).catch(function () {
      finish();
      clearTimeout(timer);
      fromCache().then(function (hit) {
        if (settled) return;
        settled = true;
        done(hit || new Response('인터넷에 연결되어 있지 않고, 담아 둔 화면도 없습니다. 연결된 뒤에 다시 열어 주세요.',
          { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
      });
    });
  }));
});
