/* 抓取每道菜的 B 站真实教程视频（一次性脚本 / 也可被后端复用） */
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

async function getCookie() {
  try {
    const r = await fetch("https://www.bilibili.com/", { headers: { "User-Agent": UA } });
    const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get("set-cookie")];
    return (sc || []).filter(Boolean).map(s => s.split(";")[0]).join("; ");
  } catch (e) { return ""; }
}

const clean = s => String(s || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, "\u201d").replace(/&amp;/g, "&");
const toSec = (d) => {
  const p = String(d || "0:0").split(":").map(n => parseInt(n) || 0);
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];
};
/* 明显不是"单菜教程"的内容，排除掉 */
const BAD = [/第\s*\d+\s*期/, /四菜一汤/, /合集/, /vlog/i, /直播回放/, /挑战/, /吃播/, /探店/];

/** 搜索 B 站视频；must=标题必须命中的关键词之一 */
async function searchBili(keyword, cookie, must) {
  const url = "https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword="
    + encodeURIComponent(keyword) + "&page=1&order=click";
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, Referer: "https://www.bilibili.com/", Cookie: cookie } });
    const j = await r.json();
    if (j.code !== 0 || !j.data || !Array.isArray(j.data.result)) return null;
    let list = j.data.result
      .filter(v => v.bvid && v.play > 10000)
      .filter(v => { const s = toSec(v.duration); return s >= 40 && s <= 1200; })  // 40秒~20分钟
      .map(v => ({ ...v, _t: clean(v.title) }))
      .filter(v => !BAD.some(re => re.test(v._t)));
    if (must && must.length) {
      const hit = list.filter(v => must.some(m => v._t.includes(m)));
      if (hit.length) list = hit; else return null;   // 命中不了就判定失败，交给下一个候选词
    }
    if (!list.length) return null;
    list.sort((a, b) => b.play - a.play);
    const v = list[0];
    return {
      bvid: v.bvid,
      title: v._t,
      author: clean(v.author),
      play: v.play,
      duration: v.duration,
      cover: (v.pic || "").replace(/^http:/, "https:").replace(/^\/\//, "https://"),
    };
  } catch (e) { return null; }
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
async function fetchDishVideo(name, cookie) {
  const rule = DISH_RULES[name] || { q: [name + " 家常做法"], must: [name] };
  for (const q of rule.q) {
    const v = await searchBili(q, cookie, rule.must);
    if (v) return v;
    await new Promise(r => setTimeout(r, 500));
  }
  // 最后放宽：不校验必含词
  return await searchBili(rule.q[0], cookie, null);
}

async function fetchAllVideos(names) {
  const cookie = await getCookie();
  const out = {};
  for (const name of names) {
    const v = await fetchDishVideo(name, cookie);
    out[name] = v;
    console.error(`${name}\t${v ? v.bvid + " | " + v.title + " | " + v.author + " | " + v.play : "未找到"}`);
    await new Promise(r => setTimeout(r, 600)); // 温柔一点，避免限流
  }
  return out;
}

module.exports = { searchBili, getCookie, fetchAllVideos, fetchDishVideo, DISH_RULES };

/* 直接运行时：抓取 data.js 中所有菜品的视频，输出 JSON 到 stdout */
if (require.main === module) {
  const D = require("../js/data.js");
  fetchAllVideos(D.FOODS.map(f => f.name)).then(res => {
    require("fs").writeFileSync(__dirname + "/../videos.snapshot.json", JSON.stringify(res, null, 2));
    console.log(JSON.stringify(res, null, 2));
  });
}
