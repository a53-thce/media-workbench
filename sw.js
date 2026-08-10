/* 自媒体创作工作台 · Service Worker
 * 纯透传模式：所有请求都走网络，绝不返回旧缓存。
 * 这样每次刷新都能看到最新内容（视频卡/小宇宙等更新即时生效），
 * 仅在完全离线时才由浏览器默认行为兜底。保留 PWA 可安装能力。 */
const CACHE = "smwb-v6";

self.addEventListener("install", (e) => self.skipWaiting());

self.addEventListener("activate", (e) => {
  // 清掉历史所有缓存，避免残留旧外壳
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

// 不拦截任何请求：直接走默认网络行为，永远拿服务器最新文件
self.addEventListener("fetch", (e) => { /* passthrough */ });
