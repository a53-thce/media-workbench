/* 抓取每道菜的 B 站真实教程视频（一次性脚本 / 也可被后端复用） */
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const crypto = require("crypto");

/* ===== 抓取策略 =====
 * B站 JSON 搜索接口（/x/web-interface/search/type）现在对服务端请求强风控，
 * 直接返回拦截页。改用：抓「搜索结果网页」HTML 解析候选 BV + 标题，
 * 再对选中的 BV 调 view 接口（/x/web-interface/view，无需签名/登录）取元数据。
 * 两者都不需要 cookie。 */

const clean = s => String(s || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, "\u201d").replace(/&amp;/g, "&");
const toSec = (d) => {
  const p = String(d || "0:0").split(":").map(n => parseInt(n) || 0);
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];
};
const fmtDur = (sec) => { sec = parseInt(sec) || 0; const m = Math.floor(sec / 60); const s = sec % 60; return m + ":" + String(s).padStart(2, "0"); };
/* 明显不是"单菜教程"的内容，排除掉 */
const BAD = [/第\s*\d+\s*期/, /四菜一汤/, /合集/, /vlog/i, /直播回放/, /挑战/, /吃播/, /探店/];

/** 调 view 接口取单个视频元数据（可用，无需签名） */
async function getView(bvid) {
  try {
    const r = await fetch("https://api.bilibili.com/x/web-interface/view?bvid=" + bvid, {
      headers: { "User-Agent": UA, Referer: "https://www.bilibili.com/" },
    });
    const j = await r.json();
    if (j.code !== 0 || !j.data) return null;
    const d = j.data;
    return {
      bvid,
      title: clean(d.title),
      author: clean(d.owner && d.owner.name),
      play: (d.stat && d.stat.view) || 0,
      duration: d.duration ? fmtDur(d.duration) : "",
      cover: (d.pic || "").replace(/^http:/, "https:").replace(/^\/\//, "https://"),
    };
  } catch (e) { return null; }
}

/** 抓搜索网页 HTML，解析候选 BV + 标题（绕过被风控的 JSON 搜索接口） */
async function searchBili(keyword, must) {
  const url = "https://search.bilibili.com/all?keyword=" + encodeURIComponent(keyword);
  let html;
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, Referer: "https://www.bilibili.com/" } });
    html = await r.text();
  } catch (e) { return null; }
  // 候选 BV（去重，保持顺序）
  const bvids = [];
  for (const m of html.matchAll(/www\.bilibili\.com\/video\/(BV[0-9A-Za-z]+)/g)) {
    if (!bvids.includes(m[1])) bvids.push(m[1]);
  }
  // 标题（来自卡片 h3 的 title 属性）
  const titles = [...html.matchAll(/bili-video-card__info--tit" title="([^"]*)"/g)].map(m => clean(m[1]));
  const cards = bvids.map((bvid, i) => ({ bvid, title: titles[i] || "" }));
  let list = cards.filter(v => v.title && !BAD.some(re => re.test(v.title)));
  if (must && must.length) {
    const hit = list.filter(v => must.some(mm => v.title.includes(mm)));
    if (hit.length) list = hit; else return null;   // 命中不了就判定失败，交给下一个候选词
  }
  if (!list.length) return null;
  // 逐个取元数据（view 接口可用），按时长/播放量筛选，取首个合格
  for (let k = 0; k < Math.min(list.length, 6); k++) {
    const meta = await getView(list[k].bvid);
    if (!meta) continue;
    const sec = toSec(meta.duration);
    if (sec < 40 || sec > 1200) continue;       // 40秒~20分钟
    if (!(meta.play > 10000)) continue;
    return meta;
  }
  return null;
}

/** 每道菜：多个候选搜索词 + 标题必含词，依次尝试直到命中 */
const DISH_RULES = {
  "番茄炒蛋":     { q: ["番茄炒蛋 家常做法", "西红柿炒鸡蛋 做法"], must: ["番茄炒蛋", "番茄炒鸡蛋", "西红柿炒蛋", "西红柿炒鸡蛋"] },
  "蒜蓉西兰花":   { q: ["蒜蓉西兰花 做法", "西兰花 家常做法"], must: ["蒜蓉西兰花", "西兰花"] },
  "可乐鸡翅":     { q: ["可乐鸡翅 家常做法"], must: ["可乐鸡翅"] },
  "葱油拌面":     { q: ["葱油拌面 做法", "葱油面 做法"], must: ["葱油拌面", "葱油面"] },
  "紫菜蛋花汤":   { q: ["紫菜蛋花汤 做法", "蛋花汤 做法"], must: ["紫菜蛋花汤", "蛋花汤", "紫菜汤"] },
  "电饭煲番茄饭": { q: ["电饭煲番茄饭 做法", "番茄饭 电饭煲"], must: ["番茄饭"] },
  "凉拌黄瓜":     { q: ["凉拌黄瓜 做法", "拍黄瓜 做法"], must: ["凉拌黄瓜", "拍黄瓜"] },
  "虾仁蒸蛋":     { q: ["虾仁蒸蛋 做法", "虾仁蒸蛋羹"], must: ["虾仁蒸蛋", "虾仁蛋羹"] },
  "番茄牛腩":     { q: ["番茄牛腩 做法", "西红柿炖牛腩 做法"], must: ["番茄牛腩", "西红柿炖牛腩", "番茄炖牛腩", "西红柿牛腩"] },
  "蚝油生菜":     { q: ["蚝油生菜 做法"], must: ["蚝油生菜"] },
  "蒸水蛋羹":     { q: ["蒸蛋羹 做法 嫩滑", "水蒸蛋 做法", "鸡蛋羹 做法"], must: ["蛋羹", "蒸蛋", "水蒸蛋"] },
  /* —— 扩充菜谱池的新菜 —— */
  "青椒肉丝":     { q: ["青椒肉丝 做法 家常"], must: ["青椒肉丝"] },
  "麻婆豆腐":     { q: ["麻婆豆腐 做法"], must: ["麻婆豆腐"] },
  "西红柿鸡蛋汤": { q: ["西红柿鸡蛋汤 做法", "番茄鸡蛋汤 做法"], must: ["西红柿鸡蛋汤", "番茄鸡蛋汤", "鸡蛋汤"] },
  "酸辣土豆丝":   { q: ["酸辣土豆丝 做法"], must: ["酸辣土豆丝", "土豆丝"] },
  "红烧肉":       { q: ["红烧肉 做法 家常"], must: ["红烧肉"] },
  "宫保鸡丁":     { q: ["宫保鸡丁 做法"], must: ["宫保鸡丁"] },
  "鱼香肉丝":     { q: ["鱼香肉丝 做法"], must: ["鱼香肉丝"] },
  "蒜蓉空心菜":   { q: ["蒜蓉空心菜 做法", "空心菜 做法"], must: ["空心菜", "通心菜"] },
  "红烧茄子":     { q: ["红烧茄子 做法"], must: ["红烧茄子"] },
  "糖醋里脊":     { q: ["糖醋里脊 做法"], must: ["糖醋里脊"] },
  "回锅肉":       { q: ["回锅肉 做法"], must: ["回锅肉"] },
  "蛋炒饭":       { q: ["蛋炒饭 做法", "扬州炒饭 做法"], must: ["蛋炒饭", "炒饭"] },
  "皮蛋瘦肉粥":   { q: ["皮蛋瘦肉粥 做法"], must: ["皮蛋瘦肉粥", "皮蛋粥"] },
  "西红柿打卤面": { q: ["西红柿打卤面 做法", "打卤面 做法"], must: ["打卤面", "西红柿打卤"] },
  "酸菜鱼":       { q: ["酸菜鱼 做法"], must: ["酸菜鱼"] },
  "红烧排骨":     { q: ["红烧排骨 做法"], must: ["红烧排骨", "排骨"] },
  "上汤娃娃菜":   { q: ["上汤娃娃菜 做法"], must: ["娃娃菜"] },
  "地三鲜":       { q: ["地三鲜 做法"], must: ["地三鲜"] },
  "白灼虾":       { q: ["白灼虾 做法"], must: ["白灼虾", "白灼"] },
};

/** 抓取单道菜：按候选词依次尝试 */
async function fetchDishVideo(name) {
  const rule = DISH_RULES[name] || { q: [name + " 家常做法"], must: [name] };
  for (const q of rule.q) {
    const v = await searchBili(q, rule.must);
    if (v) return v;
    await new Promise(r => setTimeout(r, 600));
  }
  // 最后放宽：不校验必含词
  return await searchBili(rule.q[0], null);
}

async function fetchAllVideos(names) {
  const out = {};
  let i = 0;
  const CONC = 2;
  async function worker() {
    while (i < names.length) {
      const idx = i++;
      const name = names[idx];
      let v = await fetchDishVideo(name);
      if (!v) { await new Promise(r => setTimeout(r, 1000)); v = await fetchDishVideo(name); } // 失败重试一次
      out[name] = v;
      console.error(`${name}\t${v ? v.bvid + " | " + v.title + " | " + v.author + " | " + v.play : "未找到"}`);
      await new Promise(r => setTimeout(r, 1000)); // 温柔一点，避免限流
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));
  return out;
}

module.exports = { searchBili, getView, fetchAllVideos, fetchDishVideo, DISH_RULES };

/* 直接运行时：抓取 data.js 中所有菜品的视频，输出 JSON 到 stdout */
if (require.main === module) {
  const D = require("../js/data.js");
  fetchAllVideos(D.FOODS.map(f => f.name)).then(res => {
    require("fs").writeFileSync(__dirname + "/../videos.snapshot.json", JSON.stringify(res, null, 2));
    console.log(JSON.stringify(res, null, 2));
  });
}
