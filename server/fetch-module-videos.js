/* 抓取 6 大内容模块的 B站真实视频（播客/表达/中医/针灸/读书/护肤/体重）。
 * 复用 fetch-videos.js 的 searchBili / getView（无需 cookie、绕过风控）。
 * 输出： server/videos.modules.json  ——  { "<模块id>::<标题>": videoObj }
 * 说明：键用 "title" 即可，但模块间标题理论上可能重名，这里用 "sec::title" 避免冲突，
 *       由调用方（server.js / data.js）再转成按标题检索的 VIDEOS 表。 */
"use strict";
const fs = require("fs");
const path = require("path");
const { searchBili, getView } = require("./fetch-videos.js");

const D = require("../js/data.js");

// 每个模块取 items 与用于搜索的关键词字段；kw 比 title 更适合做 B站检索
const MODULES = [
  { sec: "podcast", items: D.PODCASTS, kw: "kw", title: "title" },
  { sec: "express", items: D.EXPRESS, kw: "kw", title: "title" },
  { sec: "tcm",     items: D.TCM,     kw: "kw", title: "title" },
  { sec: "acup",    items: D.ACUP,    kw: "kw", title: "title" },
  { sec: "books",   items: D.BOOKS,   kw: "kw", title: "title" },
  { sec: "skin",    items: D.SKIN,    kw: "kw", title: "title" },
  { sec: "weight",  items: D.WEIGHT,  kw: "kw", title: "title" },
];

async function fetchOne(it, sec) {
  const key = sec + "::" + it.title;
  const kws = [it.kw, it.title].filter(Boolean);
  for (const k of kws) {
    let v = await searchBili(k, null);
    if (v) return { key, video: v };
    await new Promise(r => setTimeout(r, 600));
  }
  // 放宽：直接用标题再试一次
  try { const v = await searchBili(it.title, null); if (v) return { key, video: v }; } catch (e) {}
  return { key, video: null };
}

async function run() {
  const out = {};
  let i = 0;
  const all = [];
  for (const m of MODULES) for (const it of m.items) all.push({ it, sec: m.sec });
  const CONC = 2;
  async function worker() {
    while (i < all.length) {
      const idx = i++;
      const { it, sec } = all[idx];
      let r;
      try { r = await fetchOne(it, sec); }
      catch (e) { r = { key: sec + "::" + it.title, video: null }; }
      if (r.video) out[r.key] = r.video;
      console.error(`[${sec}] ${it.title}\t${r.video ? r.video.bvid + " | " + r.video.title + " | " + r.video.author + " | " + r.video.play : "未找到"}`);
      await new Promise(res => setTimeout(res, 1000));
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));
  const file = path.join(__dirname, "videos.modules.json");
  fs.writeFileSync(file, JSON.stringify(out, null, 2), "utf8");
  const ok = Object.values(out).filter(Boolean).length;
  console.log(`\n[done] 已抓取 ${ok}/${all.length} 条模块视频 -> ${file}`);
}

run().catch(e => { console.error("抓取失败", e); process.exit(1); });
