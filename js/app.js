/* ===== 自媒体创作工作台 · 交互逻辑 ===== */
(function () {
  "use strict";
  const D = window.DATA;

  /* ---------- 本地存储 ---------- */
  const ls = {
    get(k, def) { try { const v = localStorage.getItem("smwb_" + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem("smwb_" + k, JSON.stringify(v)); } catch (e) { toast("存储空间不足，照片可能未保存"); } },
  };

  /* ---------- 工具 ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const pad = (n) => (n < 10 ? "0" + n : "" + n);
  const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fmtTime = (ts) => { const d = new Date(ts); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
  const dayIndex = () => { const n = new Date(); const s = new Date(n.getFullYear(), 0, 0); return Math.floor((n - s) / 86400000); };
  const seed = () => dayIndex() + (parseInt(ls.get("refreshSeed", "0")) || 0);
  const rotate = (arr, n) => { const k = ((n % arr.length) + arr.length) % arr.length; return arr.slice(k).concat(arr.slice(0, k)); };

  const platformUrls = (kw) => {
    const e = encodeURIComponent(kw);
    return {
      bili: "https://search.bilibili.com/all?keyword=" + e,
      douyin: "https://www.douyin.com/search/" + e,
      xhs: "https://www.xiaohongshu.com/search_result?keyword=" + e,
    };
  };
  const platHTML = (kw) => {
    const u = platformUrls(kw);
    return `<div class="platforms">
      <a href="${u.bili}" target="_blank" rel="noopener">📺 B站攻略</a>
      <a href="${u.douyin}" target="_blank" rel="noopener">🎵 抖音</a>
      <a href="${u.xhs}" target="_blank" rel="noopener">📕 小红书</a>
    </div>`;
  };

  /* ---------- 视频（B站真实教程，可内嵌播放） ---------- */
  const esc = (s) => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const fmtPlay = (n) => n >= 10000 ? (n / 10000).toFixed(n >= 1000000 ? 0 : 1).replace(/\.0$/, "") + "万" : String(n || 0);
  /** 复制文本到剪贴板（带降级方案：非安全上下文 / 旧浏览器用 execCommand） */
  function copyText(text) {
    const t = String(text == null ? "" : text);
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(t).then(() => true).catch(() => fallbackCopy(t));
    }
    return Promise.resolve(fallbackCopy(t));
  }
  function fallbackCopy(t) {
    try {
      const ta = document.createElement("textarea");
      ta.value = t; ta.style.position = "fixed"; ta.style.top = "-9999px"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.focus(); ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  /** 从剪贴板读取并追加进文本域；失败则提示手动粘贴 */
  async function pasteInto(ta) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        const txt = await navigator.clipboard.readText();
        if (txt) { ta.value = (ta.value ? ta.value + "\n" : "") + txt; ta.focus(); toast("已粘贴剪贴板内容 📋"); return; }
      }
      toast("浏览器限制读取：请长按输入框选「粘贴」");
    } catch (e) { toast("无法读取剪贴板，请长按输入框粘贴"); }
  }
  /** 视频卡：封面 + ▶，点击就地内嵌 B站播放器 */
  function videoHTML(name) {
    if (!name) return "";
    const v = (D.VIDEOS && D.VIDEOS[name]) || (D.FOOD_VIDEOS && D.FOOD_VIDEOS[name]) || null;
    if (!v || !v.bvid) return "";
    const cover = v.cover ? esc(v.cover) + "@672w_378h_1c.webp" : "";
    return `<div class="vwrap" data-bvid="${esc(v.bvid)}">
      <div class="vthumb" role="button" tabindex="0" aria-label="播放视频教程">
        ${cover ? `<img src="${cover}" referrerpolicy="no-referrer" loading="lazy" alt="" onerror="this.remove()"/>` : ""}
        <span class="vplay">▶</span>
        ${v.duration ? `<span class="vdur">${esc(v.duration)}</span>` : ""}
        <span class="vtag">跟着视频学</span>
      </div>
      <div class="vmeta">
        <div class="vtitle">${esc(v.title)}</div>
        <div class="vsub">UP · ${esc(v.author)} · ▶ ${fmtPlay(v.play)}播放
          <a href="https://www.bilibili.com/video/${esc(v.bvid)}" target="_blank" rel="noopener">B站打开 ↗</a></div>
      </div>
    </div>`;
  }
  /** 小宇宙搜索链接（播客模块用）：跳到 xiaoyuzhoufm 站内搜索 */
  function xyyHTML(title) {
    if (!title) return "";
    const q = encodeURIComponent(title);
    return `<a class="xyy-search" href="https://www.xiaoyuzhoufm.com/search?q=${q}" target="_blank" rel="noopener">🔍 小宇宙搜「${esc(title)}」↗</a>`;
  }
  /** 点击封面 → 就地替换为 iframe 播放器 */
  function playVideo(wrap) {
    if (!wrap || wrap.dataset.playing === "1") return;
    const bvid = wrap.dataset.bvid; if (!bvid) return;
    wrap.dataset.playing = "1";
    const thumb = $(".vthumb", wrap);
    const box = document.createElement("div");
    box.className = "vplayer";
    box.innerHTML = `<iframe src="https://player.bilibili.com/player.html?bvid=${encodeURIComponent(bvid)}&page=1&autoplay=1&danmaku=0&high_quality=1"
      scrolling="no" frameborder="0" allowfullscreen="true" allow="autoplay; fullscreen; encrypted-media"></iframe>`;
    if (thumb) thumb.replaceWith(box); else wrap.prepend(box);
  }

  function toast(msg) {
    let t = $(".toast");
    if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("show");
    clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove("show"), 1900);
  }

  /* ---------- 收藏状态 ---------- */
  let collections = ls.get("collected", {});       // { key: {sec,title,sub,body} }
  let watchlater = ls.get("watchlater", {});       // { key: {sec,title,sub} } 稍后看
  let itemIndex = {};                              // 当前板块可收藏项 { key:{sec,title,sub,body} }
  let collTab = "fav";                             // 收藏抽屉当前标签：fav / wl
  /* 收藏 / 稍后看 切换（菜谱卡用 cook-<菜名> 作 key，可带视频卡） */
  function toggleStore(key, kind) {
    const store = kind === "fav" ? collections : watchlater;
    const name = key.replace(/^cook-/, "");
    if (store[key]) {
      delete store[key];
      toast(kind === "fav" ? "已取消收藏" : "已移出稍后看 🔖");
    } else {
      const f = D.FOODS.find(x => x.name === name);
      store[key] = { sec: "cook", title: name, sub: f ? (f.cuisine + " · " + f.difficulty) : "", body: "" };
      toast(kind === "fav" ? "已收藏到专属收藏夹 ★" : "已加入稍后看 🔖");
    }
    ls.set(kind === "fav" ? "collected" : "watchlater", store);
    return !!store[key];
  }

  /* ---------- 导航 ---------- */
  const navEl = $("#nav");
  navEl.innerHTML = D.NAV.map(n => `<button class="nav-item" data-sec="${n.id}"><span class="ico">${n.ico}</span><span>${n.label}</span></button>`).join("");
  $$(".nav-item", navEl).forEach(b => b.addEventListener("click", () => go(b.dataset.sec)));

  let currentSec = "plan";
  // 每次挂载都新建内容节点，避免重复绑定事件监听器
  function mount(sec) {
    currentSec = sec;
    $$(".nav-item", navEl).forEach(b => b.classList.toggle("active", b.dataset.sec === sec));
    const meta = D.NAV.find(n => n.id === sec);
    $("#topTitle").textContent = meta ? meta.label : "创作工作台";
    closeSidebar();
    const old = $("#content");
    const c = document.createElement("section");
    c.className = "content"; c.id = "content";
    old.replaceWith(c);
    c.innerHTML = (RENDER[sec] || (() => "<p>建设中</p>"))();
    (BIND[sec] || (() => {}))(c);
    window.scrollTo(0, 0);
  }
  function go(sec) { mount(sec); }

  /* ===================================================================
     渲染器 RENDER[sec]() -> HTML  绑定器 BIND[sec](c)
  =================================================================== */
  const RENDER = {};
  const BIND = {};

  /* ---------- 每日计划 ---------- */
  RENDER.plan = () => {
    const q = D.QUOTES[dayIndex() % D.QUOTES.length];
    const today = dateKey(new Date());
    const checks = ls.get("checkins", []);
    const done = checks.includes(today);
    return `
      <div class="hero-card">
        <div class="cn">${q.cn}</div>
        <div class="en">${q.en}</div>
        <div class="date">${today} · 今天也要元气满满 🌿</div>
      </div>
      <div class="stat-row" id="stats">
        ${statHTML()}
      </div>
      <div class="card">
        <div class="cal-head">
          <span class="mtitle" id="calTitle"></span>
          <button id="prevM">‹</button><button id="nextM">›</button>
        </div>
        <div class="cal-grid" id="calGrid"></div>
        <button class="sign-btn ${done ? "signed" : ""}" id="signBtn">${done ? "✓ 今日已签到" : "☀ 签到今天"}</button>
      </div>
      <div class="card">
        <h3>📝 每日待办清单</h3>
        <div class="progress-wrap">
          <div class="progress-bar"><div class="progress-fill" id="progFill"></div></div>
          <div class="progress-text" id="progText"></div>
        </div>
        <div id="todoList"></div>
        <div class="add-todo">
          <input id="todoInp" placeholder="新增一个待办，比如『写一篇笔记』" maxlength="40" />
          <button id="todoAdd">添加</button>
        </div>
      </div>
      <p class="refresh-hint">提示：晚上 10:30 前记得完成「提醒睡觉」待办，到点会温柔提醒你 🌙</p>`;
  };

  function statHTML() {
    const checks = ls.get("checkins", []);
    const s = new Set(checks);
    const ym = dateKey(new Date()).slice(0, 7);
    const month = checks.filter(k => k.startsWith(ym)).length;
    let streak = 0; const d = new Date();
    if (!s.has(dateKey(d))) d.setDate(d.getDate() - 1);
    while (s.has(dateKey(d))) { streak++; d.setDate(d.getDate() - 1); }
    return `<div class="stat"><div class="num">${streak}</div><div class="lab">连续打卡</div></div>
            <div class="stat"><div class="num">${month}</div><div class="lab">本月签到</div></div>
            <div class="stat"><div class="num">${checks.length}</div><div class="lab">累计签到</div></div>`;
  }

  let calMonth = new Date().getMonth(), calYear = new Date().getFullYear();
  function renderCalendar(c) {
    const grid = $("#calGrid", c); if (!grid) return;
    const first = new Date(calYear, calMonth, 1);
    const startDow = first.getDay();
    const days = new Date(calYear, calMonth + 1, 0).getDate();
    const checks = new Set(ls.get("checkins", []));
    const todayK = dateKey(new Date());
    $("#calTitle", c).textContent = `${calYear} 年 ${calMonth + 1} 月`;
    let html = ["日", "一", "二", "三", "四", "五", "六"].map(d => `<div class="cal-dow">${d}</div>`).join("");
    for (let i = 0; i < startDow; i++) html += `<div class="cal-cell empty"></div>`;
    for (let day = 1; day <= days; day++) {
      const k = `${calYear}-${pad(calMonth + 1)}-${pad(day)}`;
      const cls = ["cal-cell"];
      if (checks.has(k)) cls.push("done");
      if (k === todayK) cls.push("today");
      html += `<div class="${cls.join(" ")}" data-k="${k}">${day}</div>`;
    }
    grid.innerHTML = html;
  }

  let editingTodoId = null;
  function renderTodos(c) {
    const wrap = $("#todoList", c); if (!wrap) return;
    let todos = ls.get("todos", null);
    if (!todos) {
      todos = [
        { id: "t1", text: "播客精选", tag: "收听" },
        { id: "t2", text: "表达跟练", tag: "练习" },
        { id: "t3", text: "中医养生知识", tag: "学习" },
        { id: "t4", text: "晚上 10:30 提醒睡觉", tag: "作息" },
      ];
      ls.set("todos", todos);
    }
    const doneMap = ls.get("todo_done", {});
    const todayK = dateKey(new Date());
    const doneToday = doneMap[todayK] || {};
    wrap.innerHTML = todos.map(t => {
      if (t.id === editingTodoId) {
        return `<div class="todo editing" data-id="${t.id}">
          <div class="chk">${doneToday[t.id] ? "✓" : ""}</div>
          <input class="todo-edit" id="todoEdit" value="${t.text.replace(/"/g, "&quot;")}" maxlength="40" />
          <button class="edit-ok" data-ok="${t.id}" title="保存">✓</button>
        </div>`;
      }
      return `<div class="todo ${doneToday[t.id] ? "done" : ""}" data-id="${t.id}">
        <div class="chk">${doneToday[t.id] ? "✓" : ""}</div>
        <div class="txt">${t.text}${t.tag ? `<span class="tag">${t.tag}</span>` : ""}</div>
        <div class="todo-ops">
          <button class="edit" data-edit="${t.id}" title="修改">✎</button>
          <button class="del" data-del="${t.id}" title="删除">✕</button>
        </div>
      </div>`;
    }).join("") || `<p class="empty-tip">还没有待办，下面加一个吧～</p>`;
    const total = todos.length, done = todos.filter(t => doneToday[t.id]).length;
    const pct = total ? Math.round(done / total * 100) : 0;
    const fill = $("#progFill", c), txt = $("#progText", c);
    if (fill) fill.style.width = pct + "%";
    if (txt) txt.textContent = `今日完成 ${done}/${total} · ${pct}%`;

    if (editingTodoId) {
      const inp = $("#todoEdit", c);
      if (inp) {
        inp.focus(); inp.select();
        const commit = () => {
          if (editingTodoId == null) return;
          const v = inp.value.trim();
          const id = editingTodoId; editingTodoId = null;
          if (v) { const ts = ls.get("todos", []); const x = ts.find(z => z.id === id); if (x) { x.text = v; ls.set("todos", ts); } }
          renderTodos(c);
        };
        inp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") { e.preventDefault(); commit(); }
          else if (e.key === "Escape") { editingTodoId = null; renderTodos(c); }
        });
        inp.addEventListener("blur", commit);
        const okBtn = $(".edit-ok", c);
        if (okBtn) okBtn.addEventListener("click", commit);
      }
    }
  }

  BIND.plan = (c) => {
    renderCalendar(c); renderTodos(c);
    $("#stats", c).innerHTML = statHTML();

    $("#prevM", c).addEventListener("click", () => { calMonth--; if (calMonth < 0) { calMonth = 11; calYear--; } renderCalendar(c); });
    $("#nextM", c).addEventListener("click", () => { calMonth++; if (calMonth > 11) { calMonth = 0; calYear++; } renderCalendar(c); });

    $("#calGrid", c).addEventListener("click", (e) => {
      const cell = e.target.closest(".cal-cell[data-k]"); if (!cell) return;
      const k = cell.dataset.k;
      let checks = ls.get("checkins", []);
      if (checks.includes(k)) checks = checks.filter(x => x !== k); else checks.push(k);
      ls.set("checkins", checks);
      renderCalendar(c); $("#stats", c).innerHTML = statHTML();
    });

    $("#signBtn", c).addEventListener("click", () => {
      const k = dateKey(new Date());
      let checks = ls.get("checkins", []);
      const was = checks.includes(k);
      if (was) checks = checks.filter(x => x !== k); else checks.push(k);
      ls.set("checkins", checks);
      const btn = $("#signBtn", c);
      btn.classList.toggle("signed", !was);
      btn.textContent = was ? "☀ 签到今天" : "✓ 今日已签到";
      renderCalendar(c); $("#stats", c).innerHTML = statHTML();
      toast(was ? "已取消今日签到" : "签到成功，继续保持 🌿");
    });

    $("#todoList", c).addEventListener("click", (e) => {
      const del = e.target.closest("[data-del]");
      if (del) {
        const id = del.dataset.del;
        let todos = ls.get("todos", []).filter(t => t.id !== id);
        ls.set("todos", todos); renderTodos(c); toast("已删除待办"); return;
      }
      const ed = e.target.closest("[data-edit]");
      if (ed) { editingTodoId = ed.dataset.edit; renderTodos(c); return; }
      if (e.target.closest("[data-ok]")) return; // 保存按钮由直接监听处理
      const row = e.target.closest(".todo"); if (!row) return;
      const id = row.dataset.id;
      const todayK = dateKey(new Date());
      const doneMap = ls.get("todo_done", {});
      doneMap[todayK] = doneMap[todayK] || {};
      doneMap[todayK][id] = !doneMap[todayK][id];
      ls.set("todo_done", doneMap);
      renderTodos(c);
    });

    const add = () => {
      const inp = $("#todoInp", c); const v = inp.value.trim(); if (!v) return;
      const todos = ls.get("todos", []);
      todos.push({ id: "t" + Date.now(), text: v, tag: "" });
      ls.set("todos", todos); inp.value = ""; renderTodos(c);
    };
    $("#todoAdd", c).addEventListener("click", add);
    $("#todoInp", c).addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });

    maybeSleepReminder();
  };

  function maybeSleepReminder() {
    const now = new Date();
    const t4 = ls.get("todos", []).find(t => t.id === "t4");
    if (!t4) return;
    const doneMap = ls.get("todo_done", {}); const todayK = dateKey(now);
    const done = (doneMap[todayK] || {})["t4"];
    if (!done && now.getHours() === 22 && now.getMinutes() >= 25) {
      if (!ls.get("sleepReminded", "")) { ls.set("sleepReminded", todayK); setTimeout(() => toast("🌙 快 10:30 啦，记得准备睡觉哦"), 1200); }
    }
  }

  /* ---------- 通用收藏卡片板块（含"今日推荐"） ---------- */
  function dailyBadge() {
    const up = D.updatedAt ? new Date(D.updatedAt) : new Date();
    const label = (up.getMonth() + 1) + "月" + up.getDate() + "日 09:00";
    return `<div class="daily-badge">📅 每日 09:00 更新 · 已刷新（${label}）</div>`;
  }
  function collectSection(sec, items, fields, opts) {
    opts = opts || {};
    itemIndex = {};
    const list = rotate(items, seed());
    RENDER[sec] = () => {
      const dItem = (D.DAILY && D.DAILY[sec]) ? D.DAILY[sec] : null;
      let dailyHTML = "", gridList = list;
      if (dItem) {
        const dKey = sec + "-daily";
        itemIndex[dKey] = { sec, title: dItem[fields.title], sub: dItem[fields.sub] || "", body: dItem[fields.body] || "" };
        const on = !!collections[dKey];
        const subLine = fields.sub ? `<div class="meta">${dItem[fields.sub]}</div>` : "";
        dailyHTML = `<div class="card collect-card daily-card">
          <span class="daily-ribbon">🌟 今日推荐</span>
          <button class="fav-btn ${on ? "on" : ""}" data-fav="${dKey}" title="收藏">${on ? "★" : "☆"}</button>
          <div class="cbody"><h3>${dItem[fields.title]}</h3>${subLine}<p>${dItem[fields.body]}</p></div>
          ${videoHTML(dItem[fields.title])}
          ${opts.xiaoyuzhou ? xyyHTML(dItem[fields.title]) : ""}
          ${platHTML(dItem[fields.kw])}
        </div>`;
        gridList = list.filter(it => it !== dItem); // 当日推荐不在列表里重复
      }
      const cards = gridList.map((it, i) => {
        const key = sec + "-" + i;
        itemIndex[key] = { sec, title: it[fields.title], sub: it[fields.sub] || "", body: it[fields.body] || "" };
        const on = !!collections[key];
        const subLine = fields.sub ? `<div class="meta">${it[fields.sub]}</div>` : "";
        return `<div class="card collect-card">
          <button class="fav-btn ${on ? "on" : ""}" data-fav="${key}" title="收藏">${on ? "★" : "☆"}</button>
          <div class="cbody"><h3>${it[fields.title]}</h3>${subLine}<p>${it[fields.body]}</p></div>
          ${videoHTML(it[fields.title])}
          ${opts.xiaoyuzhou ? xyyHTML(it[fields.title]) : ""}
          ${platHTML(it[fields.kw])}
        </div>`;
      }).join("");
      const showBadge = (D.DAILY && D.DAILY[sec]) || sec === "podcast";
      const sub = fields.intro ? `<p class="section-sub">${fields.intro}</p>` : "";
      return (showBadge ? dailyBadge() : "") + dailyHTML + `<div class="grid">${cards}</div>` + sub;
    };
    BIND[sec] = (c) => {
      c.addEventListener("click", (e) => {
        const thumb = e.target.closest(".vthumb");
        if (thumb) { playVideo(thumb.closest(".vwrap")); return; }
        const fb = e.target.closest("[data-fav]"); if (!fb) return;
        const key = fb.dataset.fav;
        if (collections[key]) { delete collections[key]; toast("已取消收藏"); }
        else { const it = itemIndex[key]; collections[key] = { sec, title: it.title, sub: it.sub, body: it.body }; toast("已收藏到专属收藏夹 ★"); }
        ls.set("collected", collections);
        const on = !!collections[key];
        fb.classList.toggle("on", on); fb.textContent = on ? "★" : "☆";
      });
    };
  }

  collectSection("podcast", D.PODCASTS, { title: "title", sub: "cat", body: "desc", kw: "kw", intro: "每天 9:00 为你精选经济 · 毛选 · 女性成长等热播，点卡片可跳各平台收听。" }, { xiaoyuzhou: true });
  collectSection("express", D.EXPRESS, { title: "title", sub: "scene", body: "text", kw: "kw", intro: "可背诵的小短篇，日常与职场都能直接拿来练嘴。点 ☆ 收藏常用篇目。" });
  collectSection("tcm", D.TCM, { title: "title", sub: "type", body: "body", kw: "kw", intro: "中医养生科普卡片：食疗 / 艾灸 / 作息。每张可收藏，兼容针灸查阅。" });
  collectSection("acup", D.ACUP, { title: "title", sub: "type", body: "body", kw: "kw", intro: "针灸穴位常识与基础理疗科普，内置 B站 / 抖音 / 小红书检索关键词。" });
  collectSection("books", D.BOOKS, { title: "title", sub: "cat", body: "desc", kw: "kw", intro: "长脑子的书单：历史 / 文学 / 通识，在抖音或播客里搜同名也能听解读。" });
  collectSection("skin", D.SKIN, { title: "title", sub: "type", body: "body", kw: "kw", intro: "护肤日常：步骤 / 肤质 / 换季 / 平价 / 避雷 / 成分，一篇看懂。" });
  collectSection("weight", D.WEIGHT, { title: "title", sub: "type", body: "body", kw: "kw", intro: "无节食 · 居家运动 · 饮食搭配 · 健康减脂，可持续才有效。" });

  /* ---------- 学习模块（菜品做法，含"今日推荐料理" + 每天随机新菜 + 加载更多） ---------- */
  let cookShuffleSeed = null;   // null=按日期随机；非 null=手动"换一批"的随机种子
  let cookShown = 18;           // 当前已展示的"非推荐"菜数量
  let cookCuisine = "全部";     // 菜系筛选
  let cookDiff = "全部";        // 难度筛选
  let cookEl = null;           // 当前 #content 容器引用（mount 时由 BIND.cook 赋值，供 renderCookOnly/onCookLoadMore 使用）
  // 本地确定性打乱（与 data.js 解耦，便于先筛选再洗牌）
  function localShuffle(arr, seed) {
    let s = (seed >>> 0) || 1;
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const j = s % (i + 1);
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function getCookPool() {
    let pool = D.FOODS;
    if (cookCuisine !== "全部") pool = pool.filter(f => f.cuisine === cookCuisine);
    if (cookDiff !== "全部") pool = pool.filter(f => f.difficulty === cookDiff);
    if (!pool.length) return [];
    const todayN = parseInt(new Date().toISOString().slice(0, 10).replace(/-/g, ""), 10);
    const seed = cookShuffleSeed != null ? cookShuffleSeed : todayN;
    return localShuffle(pool, seed);
  }
  function cookFavHTML(name) {
    const fk = "cook-" + name;
    const onFav = !!collections[fk];
    const onWl = !!watchlater[fk];
    return `<div class="cook-acts">
      <button class="act-btn fav ${onFav ? "on" : ""}" data-fav="${fk}" title="收藏">${onFav ? "★" : "☆"}</button>
      <button class="act-btn wl ${onWl ? "on" : ""}" data-wl="${fk}" title="稍后看">${onWl ? "🔖" : "🕘"}</button>
    </div>`;
  }
  function cookDailyHTML(d) {
    return `<div class="card cook-card daily-card">
      <span class="daily-ribbon">🌟 今日推荐料理</span>
      <div class="cook-head" style="display:flex;justify-content:space-between;align-items:center;cursor:pointer">
        <div><h3>${d.name}</h3><div class="meta">⏱ ${d.time} · ${d.cuisine} · ${d.difficulty}</div></div>
        <div class="cook-head-right">${cookFavHTML(d.name)}<span class="cook-arrow">▴</span></div>
      </div>
      ${videoHTML(d.name)}
      <ol class="cook-steps" style="display:block;margin:10px 0 0;padding-left:20px">${d.steps.map(s => `<li style="margin:5px 0">${s}</li>`).join("")}</ol>
      ${platHTML(d.kw)}
    </div>`;
  }
  function cookCardHTML(f, i) {
    return `<div class="card cook-card" data-i="${i}">
      <div class="cook-head" style="display:flex;justify-content:space-between;align-items:center;cursor:pointer">
        <div><h3>${f.name}</h3><div class="meta">⏱ ${f.time} · ${f.cuisine} · ${f.difficulty}</div></div>
        <div class="cook-head-right">${cookFavHTML(f.name)}<span class="cook-arrow">▾</span></div>
      </div>
      ${videoHTML(f.name)}
      <ol class="cook-steps" style="display:none;margin:10px 0 0;padding-left:20px">${f.steps.map(s => `<li style="margin:5px 0">${s}</li>`).join("")}</ol>
      ${platHTML(f.kw)}
    </div>`;
  }
  function onCookShuffle() { cookShuffleSeed = (Math.random() * 1e9) | 0; cookShown = 18; renderCookOnly(); }
  function onCookReset() { cookShuffleSeed = null; cookShown = 18; renderCookOnly(); }
  function onCookLoadMore() {
    const c = cookEl; if (!c) return;
    const grid = $("#cookGrid", c); if (!grid) return;
    const featured = getCookPool();
    const start = 1 + cookShown;
    cookShown += 18;
    const end = Math.min(1 + cookShown, featured.length);
    for (let k = start; k < end; k++) {
      const wrap = document.createElement("div");
      wrap.innerHTML = cookCardHTML(featured[k], k - 1);
      grid.appendChild(wrap.firstElementChild);
    }
    const moreBtn = $("#cookMore", c);
    if ((1 + cookShown) >= featured.length) {
      const tail = moreBtn ? moreBtn.parentElement : null;
      if (tail) tail.outerHTML = `<p class="section-sub" style="text-align:center;margin:16px 0">已经到底啦，共 ${featured.length} 道美食 🍽</p>`;
    } else if (moreBtn) {
      moreBtn.textContent = `⬇ 加载更多美食（还有 ${featured.length - 1 - cookShown} 道）`;
    }
  }
  function bindCookShuffle(c) {
    const sh = $("#cookShuffle", c); if (sh) sh.onclick = onCookShuffle;
    const rs = $("#cookReset", c); if (rs) rs.onclick = onCookReset;
    const lm = $("#cookMore", c); if (lm) lm.onclick = onCookLoadMore;
  }
  function renderCookOnly() {
    const c = cookEl;
    if (!c) return;
    c.innerHTML = RENDER.cook();
    bindCookShuffle(c);
  }
  RENDER.cook = () => {
    const featured = getCookPool();
    const d = featured[0];
    const rest = featured.slice(1, 1 + cookShown);
    const hasMore = (1 + cookShown) < featured.length;
    const cuisines = D.CUISINES || ["全部"];
    const diffs = D.DIFFICULTIES || ["全部"];
    const filterBar = `<div class="cook-filters">
      <div class="filter-row"><span class="filter-label">菜系</span>${cuisines.map(c => `<button class="chip ${cookCuisine === c ? "on" : ""}" data-cuisine="${c}">${c}</button>`).join("")}</div>
      <div class="filter-row"><span class="filter-label">难度</span>${diffs.map(x => `<button class="chip ${cookDiff === x ? "on" : ""}" data-diff="${x}">${x}</button>`).join("")}</div>
    </div>`;
    const bar = `<div class="cook-bar">
        <button class="cook-shuffle" id="cookShuffle" type="button">🎲 换一批新美食</button>
        ${cookShuffleSeed ? `<button class="cook-shuffle ghost" id="cookReset" type="button">🌞 回到今日</button>` : ""}
      </div>`;
    const gridArea = d
      ? (cookDailyHTML(d) + `<div class="grid" id="cookGrid">` + rest.map((f, i) => cookCardHTML(f, i)).join("") + `</div>`)
      : `<p class="empty-tip">这个筛选组合下暂时没有菜谱，换个菜系或难度试试～</p>`;
    const moreBar = hasMore
      ? `<div class="cook-more"><button class="cook-loadmore" id="cookMore" type="button">⬇ 加载更多美食（还有 ${featured.length - 1 - cookShown} 道）</button></div>`
      : `<p class="section-sub" style="text-align:center;margin:16px 0">已经到底啦，共 ${featured.length} 道美食 🍽</p>`;
    return dailyBadge() +
      `<p class="section-sub">零基础上手 · 家常快手美食 🍳 每道菜都配了 B站真实教程视频，点 ▶ 就能边看边学。筛选后共 ${featured.length} 道，已显示 ${rest.length + 1} 道。</p>` +
      bar + filterBar + gridArea + moreBar;
  };
  BIND.cook = (c) => {
    cookEl = c;   // 缓存当前 #content 容器（RENDER.cook 输出直接进它，没有 id="cook" 包裹层）
    c.addEventListener("click", (e) => {
      // 0) 筛选 chips
      const cu = e.target.closest("[data-cuisine]");
      if (cu) { cookCuisine = cu.dataset.cuisine; cookShown = 18; renderCookOnly(); return; }
      const df = e.target.closest("[data-diff]");
      if (df) { cookDiff = df.dataset.diff; cookShown = 18; renderCookOnly(); return; }
      // 1) 收藏 / 稍后看 按钮
      const fb = e.target.closest("[data-fav]");
      if (fb) { const on = toggleStore(fb.dataset.fav, "fav"); fb.classList.toggle("on", on); fb.textContent = on ? "★" : "☆"; return; }
      const wb = e.target.closest("[data-wl]");
      if (wb) { const on = toggleStore(wb.dataset.wl, "wl"); wb.classList.toggle("on", on); wb.textContent = on ? "🔖" : "🕘"; return; }
      // 2) 点封面 → 就地播放视频
      const thumb = e.target.closest(".vthumb");
      if (thumb) { playVideo(thumb.closest(".vwrap")); return; }
      // 3) 点视频区其它地方（如 B站链接）→ 不触发折叠
      if (e.target.closest(".vwrap")) return;
      // 4) 点标题栏 → 展开/收起做法
      const head = e.target.closest(".cook-head"); if (!head) return;
      const card = head.closest(".cook-card");
      const ol = $(".cook-steps", card); const ar = $(".cook-arrow", card);
      const open = ol.style.display === "none";
      ol.style.display = open ? "block" : "none";
      ar.textContent = open ? "▴" : "▾";
    });
    // 键盘可达性：封面聚焦后回车/空格播放
    c.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const thumb = e.target.closest(".vthumb"); if (!thumb) return;
      e.preventDefault(); playVideo(thumb.closest(".vwrap"));
    });
    bindCookShuffle(c);
  };

  /* ---------- 语音备忘录 ---------- */
  const VOICE_CATS = ["生活碎碎念", "自媒体创作灵感", "中医", "学习笔记"];
  const PHOTO_TAGS = ["日常", "美食", "旅行", "工作"];
  let voiceFilter = "全部";
  let voicePhotoTag = "日常";
  let editingId = null;

  RENDER.voice = () => {
    const tabs = ["全部"].concat(VOICE_CATS).map(c => `<button class="cat-tab ${voiceFilter === c ? "active" : ""}" data-cat="${c}">${c}</button>`).join("");
    const photoChips = PHOTO_TAGS.map(t => `<button class="memo-mini ${voicePhotoTag === t ? "on" : ""}" data-ptag="${t}" style="${voicePhotoTag === t ? "background:var(--sage);color:#fff" : ""}">${t}</button>`).join("");
    return `
      <div class="cat-tabs" id="voiceTabs">${tabs}</div>
      <div class="memo-compose">
        <textarea id="memoText" placeholder="说点什么… 也可以点下方麦克风语音输入，自动转成文字"></textarea>
        <div class="memo-tools">
          <button class="voice-btn" id="voiceBtn">🎙️ 语音输入</button>
          <label class="memo-mini" style="cursor:pointer">📷 插入照片<input type="file" id="photoInp" class="photo-input" accept="image/*" multiple /></label>
          <span style="font-size:12px;color:var(--ink-soft)">照片标签：</span>${photoChips}
          <button class="memo-paste" id="memoPaste" type="button">📥 粘贴</button>
          <button class="memo-save" id="memoSave">保存</button>
        </div>
        <div id="memoPhotos" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px"></div>
      </div>
      <div class="memo-list" id="memoList"></div>`;
  };

  let pendingPhotos = []; // {src,tag}
  function renderMemoPhotos(c) {
    const box = $("#memoPhotos", c); if (!box) return;
    box.innerHTML = pendingPhotos.map((p, i) => `<div style="position:relative"><img src="${p.src}" style="width:64px;height:64px;object-fit:cover;border-radius:8px"/><span style="position:absolute;bottom:0;left:0;font-size:9px;background:var(--sage);color:#fff;padding:1px 4px;border-radius:0 0 0 8px">${p.tag}</span><button data-rm="${i}" style="position:absolute;top:-6px;right:-6px;background:#c75c4a;color:#fff;border-radius:50%;width:18px;height:18px;font-size:11px">✕</button></div>`).join("");
  }

  function renderMemos(c) {
    const list = $("#memoList", c); if (!list) return;
    let memos = ls.get("memos", []);
    if (voiceFilter !== "全部") memos = memos.filter(m => m.cat === voiceFilter);
    memos = memos.slice().sort((a, b) => b.ts - a.ts);
    if (!memos.length) { list.innerHTML = `<p class="empty-tip">还没有记录，点击麦克风开始你的第一篇日记吧 🎙️</p>`; return; }
    list.innerHTML = memos.map(m => {
      const photos = (m.photos || []).map(p => `<img src="${p.src}" alt="${p.tag}"/>`).join("");
      const editing = editingId === m.id;
      return `<div class="memo-item">
        <div class="mhead"><span class="mcat">${m.cat}</span><span>${m.date}</span></div>
        ${editing
          ? `<textarea id="editArea" style="width:100%;min-height:60px;border:1px solid var(--line);border-radius:10px;padding:8px;font-family:inherit;font-size:14px">${m.text}</textarea><div class="memo-ops"><button data-saveedit="${m.id}">保存</button><button data-canceledit>取消</button></div>`
          : `<div class="mbody">${m.text}</div>`}
        ${photos ? `<div class="memo-photos">${photos}</div>` : ""}
        ${editing ? "" : `<div class="memo-ops"><button data-copy="${m.id}">📋 复制</button><button data-edit="${m.id}">✏️ 编辑</button><button class="danger" data-delmemo="${m.id}">🗑 删除</button></div>`}
      </div>`;
    }).join("");
  }

  BIND.voice = (c) => {
    pendingPhotos = []; editingId = null;
    renderMemoPhotos(c); renderMemos(c);

    // 分类筛选
    $("#voiceTabs", c).addEventListener("click", (e) => {
      const t = e.target.closest("[data-cat]"); if (!t) return;
      voiceFilter = t.dataset.cat;
      $$(".cat-tab", $("#voiceTabs", c)).forEach(b => b.classList.toggle("active", b.dataset.cat === voiceFilter));
      renderMemos(c);
    });
    // 照片标签
    c.addEventListener("click", (e) => {
      const p = e.target.closest("[data-ptag]"); if (p) {
        voicePhotoTag = p.dataset.ptag;
        $$("[data-ptag]", c).forEach(b => { const on = b.dataset.ptag === voicePhotoTag; b.style.background = on ? "var(--sage)" : "var(--sage-soft)"; b.style.color = on ? "#fff" : "var(--sage-deep)"; });
        return;
      }
    });
    // 移除临时照片
    $("#memoPhotos", c).addEventListener("click", (e) => {
      const rm = e.target.closest("[data-rm]"); if (!rm) return;
      pendingPhotos.splice(parseInt(rm.dataset.rm), 1); renderMemoPhotos(c);
    });
    // 选照片 -> 压缩 -> 加标签
    $("#photoInp", c).addEventListener("change", (e) => {
      const files = Array.from(e.target.files || []);
      files.forEach(f => compressImage(f, (src) => { pendingPhotos.push({ src, tag: voicePhotoTag }); renderMemoPhotos(c); }));
      e.target.value = "";
    });
    // 语音输入
    const voiceBtn = $("#voiceBtn", c);
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let rec = null;
    if (SR) {
      rec = new SR(); rec.lang = "zh-CN"; rec.interimResults = false; rec.continuous = false;
      rec.onresult = (ev) => { const txt = ev.results[0][0].transcript; const ta = $("#memoText", c); ta.value = (ta.value ? ta.value + " " : "") + txt; };
      rec.onend = () => { voiceBtn.classList.remove("recording"); voiceBtn.textContent = "🎙️ 语音输入"; };
      rec.onerror = () => { voiceBtn.classList.remove("recording"); voiceBtn.textContent = "🎙️ 语音输入"; toast("语音识别失败，可手动输入"); };
    }
    voiceBtn.addEventListener("click", () => {
      if (!rec) { toast("当前浏览器不支持语音输入，已为你聚焦输入框"); $("#memoText", c).focus(); return; }
      try { rec.start(); voiceBtn.classList.add("recording"); voiceBtn.textContent = "● 录音中…"; }
      catch (e) { voiceBtn.classList.remove("recording"); voiceBtn.textContent = "🎙️ 语音输入"; }
    });
    // 保存
    $("#memoSave", c).addEventListener("click", () => {
      const text = $("#memoText", c).value.trim();
      if (!text && !pendingPhotos.length) { toast("写点什么或加张照片吧"); return; }
      const now = new Date();
      const memos = ls.get("memos", []);
      memos.push({ id: "m" + Date.now(), cat: voiceFilter === "全部" ? "生活碎碎念" : voiceFilter, text, photos: pendingPhotos.slice(), date: dateKey(now), ts: now.getTime() });
      ls.set("memos", memos);
      $("#memoText", c).value = ""; pendingPhotos = []; renderMemoPhotos(c);
      if (voiceFilter === "全部") voiceFilter = "全部";
      renderMemos(c); toast("已保存到日记 🌿");
    });
    // 粘贴剪贴板内容到输入框
    const pasteBtn = $("#memoPaste", c);
    if (pasteBtn) pasteBtn.addEventListener("click", () => pasteInto($("#memoText", c)));
    // 编辑 / 删除
    $("#memoList", c).addEventListener("click", (e) => {
      const cp = e.target.closest("[data-copy]");
      if (cp) {
        const id = cp.dataset.copy;
        const m = ls.get("memos", []).find(x => x.id === id);
        copyText(m ? m.text : "").then(ok => toast(ok ? "已复制 📋" : "复制失败，请长按文字手动复制")).catch(() => toast("复制失败，请长按文字手动复制"));
        return;
      }
      const del = e.target.closest("[data-delmemo]");
      if (del) { const id = del.dataset.delmemo; ls.set("memos", ls.get("memos", []).filter(m => m.id !== id)); editingId = null; renderMemos(c); toast("已删除"); return; }
      const ed = e.target.closest("[data-edit]");
      if (ed) { editingId = ed.dataset.edit; renderMemos(c); return; }
      const ce = e.target.closest("[data-canceledit]");
      if (ce) { editingId = null; renderMemos(c); return; }
      const se = e.target.closest("[data-saveedit]");
      if (se) {
        const id = se.dataset.saveedit; const v = $("#editArea", c).value.trim();
        const memos = ls.get("memos", []); const m = memos.find(x => x.id === id);
        if (m) { m.text = v; ls.set("memos", memos); } editingId = null; renderMemos(c); toast("已保存"); return;
      }
    });
  };

  function compressImage(file, cb) {
    const fr = new FileReader();
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 900; let { width: w, height: h } = img;
        if (w > max || h > max) { const r = Math.min(max / w, max / h); w = Math.round(w * r); h = Math.round(h * r); }
        const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
        cv.getContext("2d").drawImage(img, 0, 0, w, h);
        try { cb(cv.toDataURL("image/jpeg", 0.7)); } catch (e) { cb(fr.result); }
      };
      img.onerror = () => cb(fr.result);
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  }

  /* ---------- 灵感随笔收纳库 ---------- */
  const IDEA_TAGS = ["创作脑洞", "生活碎碎念", "情绪感悟", "工作经验", "突发灵感"];
  let ideaTag = "创作脑洞";
  RENDER.idea = () => {
    const chips = IDEA_TAGS.map(t => `<button class="idea-tag ${ideaTag === t ? "active" : ""}" data-itag="${t}">${t}</button>`).join("");
    return `
      <div class="card idea-hero">
        <div class="idea-hero-t">✍️ 灵感随笔收纳库</div>
        <div class="idea-hero-s">创作脑洞 · 生活碎碎念 · 情绪感悟 · 工作经验 · 突发灵感，全方位沉淀你的思绪</div>
      </div>
      <div class="card idea-quick">
        <div class="idea-tags">${chips}<input id="ideaCustomTag" class="idea-custom" placeholder="或自定义标签" maxlength="10"/></div>
        <textarea id="ideaText" placeholder="快速记录灵感 / 脑洞 / 碎碎念 / 感悟…（Ctrl+Enter 快速存入）"></textarea>
        <div class="idea-row">
          <input id="ideaTitle" class="idea-title" placeholder="（可选）一句话标题" maxlength="40"/>
          <button class="idea-save" id="ideaSave">存入随笔</button>
        </div>
      </div>
      <div class="timeline" id="ideaList"></div>
      <button class="idea-fab" id="ideaFab">✍ 随手记</button>`;
  };
  BIND.idea = (c) => {
    const box = $("#ideaList", c);
    const renderList = () => {
      let ideas = ls.get("ideas", []).slice().sort((a, b) => b.ts - a.ts);
      if (!ideas.length) { box.innerHTML = `<p class="empty-tip">随笔收纳库还是空的，随手记下一闪而过的好点子吧 💡</p>`; return; }
      const groups = {};
      ideas.forEach(i => { (groups[i.date] = groups[i.date] || []).push(i); });
      const dates = Object.keys(groups).sort((a, b) => b.localeCompare(a));
      box.innerHTML = dates.map(d => {
        const items = groups[d].map(i => `
          <div class="idea-card">
            ${i.title && i.title !== "（无标题）" ? `<div class="ititle">${i.title}</div>` : ""}
            ${i.text ? `<div class="itext">${i.text}</div>` : ""}
            <div class="ifoot"><span class="idea-tag">${i.tag}</span><span>${fmtTime(i.ts)}</span></div>
            <div class="memo-ops"><button class="idel" data-delidea="${i.id}">🗑 删除</button></div>
          </div>`).join("");
        return `<div class="tl-day"><div class="tl-date">${d}</div>${items}</div>`;
      }).join("");
    };
    renderList();
    c.addEventListener("click", (e) => {
      const t = e.target.closest("[data-itag]");
      if (t) { ideaTag = t.dataset.itag; $("#ideaCustomTag", c).value = ""; $$("[data-itag]", c).forEach(b => b.classList.toggle("active", b.dataset.itag === ideaTag)); return; }
      const d = e.target.closest("[data-delidea]");
      if (d) { ls.set("ideas", ls.get("ideas", []).filter(x => x.id !== d.dataset.delidea)); renderList(); toast("已删除随笔"); return; }
    });
    $("#ideaSave", c).addEventListener("click", () => {
      const title = $("#ideaTitle", c).value.trim();
      const text = $("#ideaText", c).value.trim();
      if (!title && !text) { toast("写点灵感吧～"); return; }
      const custom = $("#ideaCustomTag", c).value.trim();
      const tag = custom || ideaTag;
      const now = new Date();
      const ideas = ls.get("ideas", []);
      ideas.push({ id: "i" + Date.now(), title: title || "（无标题）", text, tag, date: dateKey(now), ts: now.getTime() });
      ls.set("ideas", ideas);
      $("#ideaTitle", c).value = ""; $("#ideaText", c).value = ""; renderList(); toast("已收纳到随笔库 💡");
    });
    const ta = $("#ideaText", c);
    ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("#ideaSave", c).click(); } });
    $("#ideaFab", c).addEventListener("click", () => { window.scrollTo({ top: 0, behavior: "smooth" }); ta.focus(); });
  };

  /* ---------- 收藏抽屉 ---------- */
  function cookColVideo(key) {
    const name = key.replace(/^cook-/, "");
    const f = D.FOODS.find(x => x.name === name);
    return f ? videoHTML(f.name) : "";
  }
  function renderCollections() {
    const body = $("#collectionsBody");
    const favKeys = Object.keys(collections);
    const wlKeys = Object.keys(watchlater);
    const tabs = `<div class="col-tabs">
      <button class="col-tab ${collTab === "fav" ? "on" : ""}" data-coltab="fav">★ 收藏 ${favKeys.length}</button>
      <button class="col-tab ${collTab === "wl" ? "on" : ""}" data-coltab="wl">🔖 稍后看 ${wlKeys.length}</button>
    </div>`;
    if (collTab === "fav") {
      if (!favKeys.length) { body.innerHTML = tabs + `<p class="empty-tip">还没有收藏哦～<br/>在任意卡片上点 ☆ 即可加入这里。</p>`; return; }
      body.innerHTML = tabs + favKeys.map(k => {
        const it = collections[k];
        const vid = k.startsWith("cook-") ? cookColVideo(k) : "";
        return `<div class="col-item">
          <div class="ct">${it.title}</div>
          ${it.sub ? `<div class="meta" style="font-size:11px;color:var(--ink-soft)">${it.sub}</div>` : ""}
          ${vid}
          <span class="cdel" data-coldel="${k}">移除</span>
        </div>`;
      }).join("");
    } else {
      if (!wlKeys.length) { body.innerHTML = tabs + `<p class="empty-tip">稍后看列表是空的～<br/>在菜谱卡上点 🕘 即可加入，留着以后慢慢学。</p>`; return; }
      body.innerHTML = tabs + wlKeys.map(k => {
        const it = watchlater[k];
        const vid = k.startsWith("cook-") ? cookColVideo(k) : "";
        return `<div class="col-item">
          <div class="ct">${it.title}</div>
          ${it.sub ? `<div class="meta" style="font-size:11px;color:var(--ink-soft)">${it.sub}</div>` : ""}
          ${vid}
          <span class="cdel" data-wldel="${k}">移除</span>
        </div>`;
      }).join("");
    }
  }
  function openCollections() { renderCollections(); $("#collectionsDrawer").classList.add("open"); $("#drawerScrim").classList.add("open"); }
  function closeCollections() { $("#collectionsDrawer").classList.remove("open"); $("#drawerScrim").classList.remove("open"); }
  $("#openCollections").addEventListener("click", () => { openCollections(); });
  $("#closeCollections").addEventListener("click", closeCollections);
  $("#drawerScrim").addEventListener("click", () => { closeCollections(); });
  $("#collectionsBody").addEventListener("click", (e) => {
    const tab = e.target.closest("[data-coltab]");
    if (tab) { collTab = tab.dataset.coltab; renderCollections(); return; }
    const tb = e.target.closest(".vthumb");
    if (tb) { playVideo(tb.closest(".vwrap")); return; }
    const d = e.target.closest("[data-coldel]");
    if (d) { delete collections[d.dataset.coldel]; ls.set("collected", collections); renderCollections(); toast("已移除收藏"); return; }
    const w = e.target.closest("[data-wldel]");
    if (w) { delete watchlater[w.dataset.wldel]; ls.set("watchlater", watchlater); renderCollections(); toast("已移出稍后看"); }
  });

  /* ---------- 侧栏移动端 ---------- */
  function openSidebar() { $("#sidebar").classList.add("open"); $("#scrim").classList.add("show"); }
  function closeSidebar() { $("#sidebar").classList.remove("open"); $("#scrim").classList.remove("show"); }
  $("#hamburger").addEventListener("click", openSidebar);
  $("#scrim").addEventListener("click", closeSidebar);

  /* ---------- 吉祥物 芽芽 ---------- */
  const mascotEl = $("#mascot");
  const GREET = ["嗨～我是芽芽，今天也要好好创作呀 🌿", "喝口水，伸个懒腰休息一下～", "灵感来了就记进灵感库 💡", "该去签到打卡啦，连续签到更棒 ☀", "养生一下，揉揉肩膀～", "今天的你超棒，抱一下！🤗", "写点东西吧，我陪着你呢～"];
  function sayMascot(msg) {
    let m = $(".mascot-msg");
    if (!m) { m = document.createElement("div"); m.className = "mascot-msg"; document.body.appendChild(m); }
    m.textContent = msg || GREET[Math.floor(Math.random() * GREET.length)];
    m.classList.add("show"); clearTimeout(m._t); m._t = setTimeout(() => m.classList.remove("show"), 2400);
  }
  mascotEl.addEventListener("click", () => {
    mascotEl.classList.remove("tap"); void mascotEl.offsetWidth; mascotEl.classList.add("tap");
    sayMascot();
  });
  // 启动后芽芽主动打招呼
  setTimeout(() => sayMascot("嗨～我是芽芽 🌱 你的创作搭子，随时戳我聊天～"), 1400);

  /* ---------- 刷新（模拟每日 9:00 推送） ---------- */
  $("#refreshBtn").addEventListener("click", async () => {
    if (window.DATA_SOURCE !== undefined) {
      // 实时模式：触发后端重新抓取
      try {
        await fetch((window.DATA_SOURCE || "").replace(/\/+$/, "") + "/api/refresh", { method: "POST" });
      } catch (e) { /* 忽略 */ }
      toast("正在拉取最新内容…");
      await loadData();
      mount(currentSec);
      toast("已更新今日精选（每日 9:00 自动推送）⟳");
    } else {
      // 静态模式：本地轮换模拟每日更新
      ls.set("refreshSeed", (parseInt(ls.get("refreshSeed", "0")) || 0) + 1);
      mount(currentSec);
      toast("已更新今日精选（模拟每日 9:00 推送）⟳");
    }
  });

  /* ---------- PWA ---------- */
  if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js?v=6").catch(() => {}));
  }

  /* ---------- 启动前拉取实时数据 ---------- */
  async function loadData() {
    // 后端注入 window.DATA_SOURCE="" 时使用同源 /api/data；否则尝试 ./data.json；再回退内置
    let url;
    if (window.DATA_SOURCE !== undefined && window.DATA_SOURCE !== null) {
      const base = (window.DATA_SOURCE || "").replace(/\/+$/, "");
      url = base ? base + "/api/data" : "/api/data";
    } else {
      url = "./data.json";
    }
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (r.ok) {
        const j = await r.json();
        if (Array.isArray(j.PODCASTS) && j.PODCASTS.length) D.PODCASTS = j.PODCASTS;
        if (Array.isArray(j.EXPRESS) && j.EXPRESS.length) D.EXPRESS = j.EXPRESS;
        if (j.DAILY) D.DAILY = j.DAILY;
        if (j.FOOD_VIDEOS && Object.keys(j.FOOD_VIDEOS).length) {
          // 后端每日抓的新视频优先，缺失的用内置快照补齐
          D.FOOD_VIDEOS = Object.assign({}, D.FOOD_VIDEOS || {}, j.FOOD_VIDEOS);
        }
        if (j.VIDEOS && Object.keys(j.VIDEOS).length) {
          // 各内容模块（播客/表达/中医/针灸/读书/护肤/体重）的视频，后端抓的优先
          D.VIDEOS = Object.assign({}, D.VIDEOS || {}, j.VIDEOS);
        }
        if (j.updatedAt) D.updatedAt = j.updatedAt;
        if (j.__live) window.__liveData = true;
      }
    } catch (e) { /* 用内置兜底 */ }
    // 兜底：保证"今日推荐"一定有——静态版/离线时按本地日期本地计算，每天 09:00 自动轮换
    if (!D.DAILY) {
      D.DAILY = (typeof D.getDaily === "function") ? D.getDaily(dateKey(new Date())) : null;
      const t = new Date();
      D.updatedAt = new Date(t.getFullYear(), t.getMonth(), t.getDate(), 9, 0, 0).toISOString();
    }
  }

  /* ---------- 启动 ---------- */
  loadData().finally(() => {
    go("plan");
  });
})();
