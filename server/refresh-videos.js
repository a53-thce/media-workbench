/* 刷新菜谱视频：重新抓取每道菜的 B站真实教程，
 * 更新 videos.snapshot.json / js/data.js(兜底) / data.json(线上实际读取)。
 * 用法： node server/refresh-videos.js
 * 也可被每日自动化调用（配合 cloudstudio 重新部署）。 */
"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const DATA_JS = path.join(ROOT, "js", "data.js");
const DATA_JSON = path.join(ROOT, "data.json");
const SNAP = path.join(ROOT, "videos.snapshot.json");
const { fetchAllVideos } = require("./fetch-videos.js");

(async () => {
  const D = require(DATA_JS);
  const names = (D.FOODS || []).map(f => f.name);
  if (!names.length) { console.error("[refresh] 未找到菜品列表"); process.exit(1); }

  const fresh = await fetchAllVideos(names);
  const prev = D.FOOD_VIDEOS || {};
  const merged = {};
  for (const n of names) merged[n] = fresh[n] || prev[n] || null;
  const ok = Object.values(merged).filter(Boolean).length;

  // 1) 写快照
  fs.writeFileSync(SNAP, JSON.stringify(merged, null, 2));

  // 2) 写 data.js（兜底，浏览器离线/无 data.json 时使用）
  let src = fs.readFileSync(DATA_JS, "utf8");
  const block = "const FOOD_VIDEOS = " + JSON.stringify(merged, null, 2) + ";";
  if (/const FOOD_VIDEOS\s*=\s*\{[\s\S]*?\n\};/.test(src)) {
    src = src.replace(/const FOOD_VIDEOS\s*=\s*\{[\s\S]*?\n\};/, block);
  } else {
    src = "const FOOD_VIDEOS = " + JSON.stringify(merged, null, 2) + ";\n" + src;
  }
  fs.writeFileSync(DATA_JS, src);

  // 3) 写 data.json（线上 loadData 实际读取）
  let dj = {};
  try { dj = JSON.parse(fs.readFileSync(DATA_JSON, "utf8")); } catch (e) {}
  dj.FOOD_VIDEOS = merged;
  fs.writeFileSync(DATA_JSON, JSON.stringify(dj, null, 2));

  console.log("[refresh] 菜谱视频已刷新 " + ok + "/" + names.length + " 条");
  process.exit(0);
})().catch(e => { console.error("[refresh] 失败：", e && e.message); process.exit(1); });
