/* 一次性：把 server/videos.modules.json（键 sec::title）转成 data.js 的 const VIDEOS（键 title），
   并加入 window.DATA / module.exports，使静态模式也能展示各模块视频卡。 */
"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = __dirname;
const mod = require("./server/videos.modules.json");

const V = {};
for (const k of Object.keys(mod)) {
  const t = k.split("::")[1];
  V[t] = mod[k];
}
const block = "const VIDEOS = " + JSON.stringify(V, null, 2) + ";\n";

const dataJs = path.join(ROOT, "js", "data.js");
let s = fs.readFileSync(dataJs, "utf8");

if (s.includes("const VIDEOS =")) {
  console.log("VIDEOS 已存在，跳过注入");
  process.exit(0);
}

const marker = 'if (typeof window !== "undefined") {';
if (!s.includes(marker)) { console.error("未找到注入锚点"); process.exit(1); }
s = s.replace(marker, block + marker);

// 同时加入 window.DATA 与 module.exports 两个导出对象
const exp = "FOODS, FOOD_VIDEOS, CUISINES, DIFFICULTIES, getDaily";
if (!s.includes(exp)) { console.error("未找到导出锚点"); process.exit(1); }
s = s.split(exp).join("FOODS, FOOD_VIDEOS, VIDEOS, CUISINES, DIFFICULTIES, getDaily");

fs.writeFileSync(dataJs, s, "utf8");
console.log("已注入 VIDEOS，共 " + Object.keys(V).length + " 条");
