/* ===================================================================
 * 自媒体创作工作台 · 后端（零依赖，仅用 Node 内置模块）
 * 功能：
 *   1. 每日 09:00 自动拉取真实播客（Apple Podcasts 免密钥搜索 API）
 *   2. 写入 workbench/data.json
 *   3. 提供 /api/data（前端读取）与 POST /api/refresh（手动刷新）
 *   4. 托管前端静态文件，并在 index.html 注入 window.DATA_SOURCE 启用实时模式
 *
 * 启动： node server/server.js   （默认端口 3000，可用 PORT 环境变量覆盖）
 * =================================================================== */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");           // workbench/
const DATA_JS = path.join(ROOT, "js", "data.js");
const DATA_JSON = path.join(ROOT, "data.json");
const PORT = process.env.PORT || 3000;

// 兜底数据（拉取失败时回退到内置精选）
const FALLBACK = require(DATA_JS);

// B站真实视频抓取（菜谱 + 内容模块）
const { fetchAllVideos } = require("./fetch-videos.js");
const { fetchModuleVideos } = require("./fetch-module-videos.js");

// 要抓取的播客方向（经济 / 毛选 / 女性成长 等）
const TERMS = ["经济", "商业", "毛选", "毛泽东", "女性成长", "自我成长", "读书"];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

/* ---------- 抓取真实播客 ---------- */
async function fetchPodcasts() {
  const out = [];
  const seen = new Set();
  for (const term of TERMS) {
    try {
      const url =
        "https://itunes.apple.com/search?media=podcast&entity=podcast&term=" +
        encodeURIComponent(term) + "&limit=4&country=CN";
      const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
      if (!res.ok) continue;
      const j = await res.json();
      for (const r of j.results || []) {
        const name = r.collectionName;
        if (!name || seen.has(name)) continue;
        seen.add(name);
        out.push({
          title: name,
          cat: r.primaryGenreName || "播客精选",
          desc: (r.artistName ? "主播：" + r.artistName + " · " : "") + (r.primaryGenreName || "热门播客"),
          kw: name,
        });
      }
    } catch (e) {
      // 单个方向失败不影响其他方向
    }
  }
  return out;
}

/* ---------- 构建数据快照 ---------- */
function todayKey() {
  const t = new Date();
  return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0");
}
/* 学习模块：每日重新抓取 B 站真实教程视频（失败则沿用内置快照） */
async function fetchFoodVideos() {
  try {
    const names = (FALLBACK.FOODS || []).map(f => f.name);
    const out = await fetchAllVideos(names) || {};
    const ok = Object.values(out).filter(Boolean).length;
    console.log("[video] 已更新菜谱视频 " + ok + "/" + names.length + " 条");
    return ok ? out : (FALLBACK.FOOD_VIDEOS || {});
  } catch (e) {
    console.log("[video] 抓取失败，沿用内置快照：" + e.message);
    return FALLBACK.FOOD_VIDEOS || {};
  }
}

/* 内容模块（播客/表达/中医/针灸/读书/护肤/体重）：每日重新抓取真实视频。
 * podcasts 用当天实时抓到的播客列表，保证视频卡与当天的播客标题一一对应。 */
async function fetchContentVideos(podcasts) {
  try {
    const out = await fetchModuleVideos(podcasts && podcasts.length ? podcasts : null) || {};
    const ok = Object.keys(out).filter(k => out[k]).length;
    console.log("[video] 已更新内容模块视频 " + ok + " 条");
    return ok ? out : (FALLBACK.VIDEOS || {});
  } catch (e) {
    console.log("[video] 内容模块抓取失败，沿用内置快照：" + e.message);
    return FALLBACK.VIDEOS || {};
  }
}

async function buildData() {
  const podcastsRaw = await fetchPodcasts();
  const podcasts = podcastsRaw.length ? podcastsRaw : FALLBACK.PODCASTS; // 网络不可达时回退
  const [foodVideos, contentVideos] = await Promise.all([
    fetchFoodVideos(),
    fetchContentVideos(podcasts),
  ]);
  const key = todayKey();
  // 每日 09:00（本地时区）作为"今日更新"时间戳
  const t = new Date();
  const updatedAt = new Date(t.getFullYear(), t.getMonth(), t.getDate(), 9, 0, 0).toISOString();
  // 实时抓到的新视频优先；抓不到的缺口用内置快照补齐，保证每天都有真实且稳定的视频
  const VIDEOS = Object.assign({}, FALLBACK.VIDEOS || {}, contentVideos);
  return {
    PODCASTS: podcasts.slice(0, 12),
    EXPRESS: FALLBACK.EXPRESS,
    TCM: FALLBACK.TCM,
    ACUP: FALLBACK.ACUP,
    BOOKS: FALLBACK.BOOKS,
    SKIN: FALLBACK.SKIN,
    WEIGHT: FALLBACK.WEIGHT,
    FOODS: FALLBACK.FOODS,
    FOOD_VIDEOS: foodVideos,         // 学习模块：每道菜的 B 站真实教程视频（每日刷新）
    VIDEOS,                          // 播客/表达/中医/针灸/读书/护肤/体重 各模块的视频卡（每日刷新真实视频）
    QUOTES: FALLBACK.QUOTES,
    DAILY: FALLBACK.getDaily(key),   // 今日推荐：表达/中医/针灸/学菜/护肤 每日 09:00 轮换
    updatedAt,
    __live: true,
  };
}

async function writeData() {
  const data = await buildData();
  fs.writeFileSync(DATA_JSON, JSON.stringify(data, null, 2), "utf8");
  const vn = Object.values(data.FOOD_VIDEOS || {}).filter(Boolean).length;
  const cv = Object.values(data.VIDEOS || {}).filter(Boolean).length;
  console.log("[data] 已更新 data.json，播客 " + data.PODCASTS.length + " 条，菜谱视频 " + vn + " 条，内容模块视频 " + cv + " 条，时间 " + data.updatedAt);
  return data;
}

/* ---------- 静态托管（并注入实时模式开关） ---------- */
function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === "/" || rel === "") rel = "/index.html";
  // 防目录穿越
  const filePath = path.normalize(path.join(ROOT, rel));
  if (!filePath.startsWith(ROOT)) { res.writeHead(403); res.end("Forbidden"); return; }

  fs.readFile(filePath, (err, buf) => {
    if (err) { res.writeHead(404); res.end("Not Found"); return; }
    const ext = path.extname(filePath).toLowerCase();
    let body = buf;
    // 注入 DATA_SOURCE：同源直接用 /api/data
    if (ext === ".html") {
      body = buf.toString("utf8").replace(
        "</head>",
        '<script>window.DATA_SOURCE="";</script></head>'
      );
    }
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(body);
  });
}

/* ---------- 路由 ---------- */
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://localhost");
  const p = u.pathname;

  if (p === "/api/data") {
    try {
      const raw = fs.readFileSync(DATA_JSON, "utf8");
      maybeRefreshStale();   // 免费档可能错过 09:00 定时任务，数据过旧则后台补刷
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(raw);
    } catch (e) {
      const data = await buildData();
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    }
    return;
  }

  if (p === "/api/refresh" && req.method === "POST") {
    const data = await writeData();
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: true, updatedAt: data.updatedAt, count: data.PODCASTS.length, daily: !!(data.DAILY && data.DAILY.express) }));
    return;
  }

  serveStatic(req, res, p);
});

/* ---------- 每日 09:00 自动刷新（免费档若睡眠则错过，由 maybeRefreshStale 兜底） ---------- */
function scheduleDaily() {
  setInterval(() => {
    const n = new Date();
    if (n.getHours() === 9 && n.getMinutes() === 0) {
      writeData().catch((e) => console.error("[cron] 刷新失败", e));
    }
  }, 60 * 1000);
}

/* 数据超过 26 小时未更新（多半是免费实例睡过了 09:00）时，后台补刷一次，保证"每天都有新内容" */
let refreshing = false;
function maybeRefreshStale() {
  if (refreshing) return;
  try {
    const j = JSON.parse(fs.readFileSync(DATA_JSON, "utf8"));
    const updated = new Date(j.updatedAt).getTime();
    if (Date.now() - updated > 26 * 3600 * 1000) {
      refreshing = true;
      console.log("[cron] 数据已超过 26h，后台补刷一次");
      writeData().finally(() => { refreshing = false; });
    }
  } catch (e) { /* 忽略 */ }
}

/* ---------- 启动 ---------- */
server.listen(PORT, "0.0.0.0", () => {
  console.log("[server] 创作工作台后端已启动： http://localhost:" + PORT);
  writeData().catch((e) => console.error("[init] 初始数据生成失败", e));
  scheduleDaily();
});
