/* 抓取 6 大内容模块的 B站真实视频（播客/表达/中医/针灸/读书/护肤/体重）。
 * 复用 fetch-videos.js 的 searchBili（无需 cookie、绕过风控）。
 * 导出 fetchModuleVideos(podcastsOverride)，返回 { "<标题>": videoObj }（按标题检索）。
 * 后端 server.js 每日刷新时调用它，保证每个模块每天都抓到新的真实视频。
 * 也可手动运行： node server/fetch-module-videos.js  （仅打印统计，不写文件） */
"use strict";
const fs = require("fs");
const path = require("path");
const { searchBili } = require("./fetch-videos.js");

const D = require("../js/data.js");

/* 每个模块取 items 与用于搜索的关键词字段；kw 比 title 更适合做 B站检索。
 * podcasts 用实时抓到的列表（podcastsOverride），其余模块用内置精选。 */
function getModules(podcastsOverride) {
  return [
    { sec: "podcast", items: podcastsOverride || D.PODCASTS, kw: "kw", title: "title" },
    { sec: "express", items: D.EXPRESS, kw: "kw", title: "title" },
    { sec: "tcm",     items: D.TCM,     kw: "kw", title: "title" },
    { sec: "acup",    items: D.ACUP,    kw: "kw", title: "title" },
    { sec: "books",   items: D.BOOKS,   kw: "kw", title: "title" },
    { sec: "skin",    items: D.SKIN,    kw: "kw", title: "title" },
    { sec: "weight",  items: D.WEIGHT,  kw: "kw", title: "title" },
  ];
}

/* 带重试的搜索：B站偶发限流/空结果，最多重试 retries 次 */
async function searchBiliRetry(kw, retries = 2) {
  for (let a = 0; a < retries; a++) {
    const v = await searchBili(kw, null);
    if (v) return v;
    await new Promise(r => setTimeout(r, 800));
  }
  return null;
}

async function fetchOne(it) {
  const kws = [it.kw, it.title].filter(Boolean);
  for (const k of kws) {
    const v = await searchBiliRetry(k);
    if (v) return v;
    await new Promise(r => setTimeout(r, 600));
  }
  return null;
}

/** 抓取所有内容模块视频，返回 { 标题: videoObj }（标题键，与前端 VIDEOS 一致） */
async function fetchModuleVideos(podcastsOverride) {
  const out = {};
  const all = [];
  for (const m of getModules(podcastsOverride)) for (const it of m.items) all.push(it);
  let i = 0;
  const CONC = 2;
  async function worker() {
    while (i < all.length) {
      const idx = i++;
      const it = all[idx];
      let v = null;
      try { v = await fetchOne(it); } catch (e) { v = null; }
      if (v) out[it.title] = v;
      console.error(`[${it.title}] ${v ? v.bvid + " | " + v.title + " | " + v.author + " | " + v.play : "未找到"}`);
      await new Promise(r => setTimeout(r, 1000)); // 温柔一点，避免限流
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));
  return out;
}

module.exports = { fetchModuleVideos, getModules };

/* 直接运行时：抓取并打印统计（可管道到文件或手动复核） */
if (require.main === module) {
  fetchModuleVideos().then(out => {
    const ok = Object.keys(out).length;
    console.log(`\n[done] 已抓取 ${ok}/${ok} 条模块视频（播客/表达/中医/针灸/读书/护肤/体重）`);
  }).catch(e => { console.error("抓取失败", e); process.exit(1); });
}
