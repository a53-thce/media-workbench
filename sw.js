/* 自媒体创作工作台 · Service Worker（离线外壳 + 可安装） */
const CACHE = "smwb-v4";
const SHELL = [
  "./",
  "./index.html",
  "./css/styles.css",
  "./js/data.js",
  "./js/app.js",
  "./manifest.webmanifest",
  "./assets/mascot.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // 跨域资源（B站封面图 / 播放器 iframe 等）不拦截，交给浏览器原生处理
  if (url.origin !== self.location.origin) return;
  // 数据/接口走网络优先，避免缓存拖住新内容
  if (url.pathname.endsWith("data.json") || url.pathname.startsWith("/api/")) {
    e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
    return;
  }
  // 应用外壳：缓存优先，回写网络副本
  if (e.request.method === "GET") {
    e.respondWith(
      caches.match(e.request).then((hit) => {
        const net = fetch(e.request).then((res) => {
          if (res && res.status === 200 && res.type === "basic") {
            const cp = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp));
          }
          return res;
        }).catch(() => hit);
        return hit || net;
      })
    );
  }
});
