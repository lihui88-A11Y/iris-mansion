/* ========== 鸢尾古堡 · 视觉小说引擎 ==========
 * 剧本语法见 README.md「剧本写法」一节。
 */
(() => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const game = $("#game");
  const el = {
    bg: $("#bg"), chars: $("#chars"), fx: $("#fx"), hud: $("#hud"),
    textbox: $("#textbox"), name: $("#namebox"), text: $("#text"), next: $("#next-ind"),
    choices: $("#choices"), toast: $("#toast"), chapter: $("#chapter-card"),
    panel: $("#panel"), panelTitle: $("#panel-title"), panelBody: $("#panel-body"),
    title: $("#title-screen"), ending: $("#ending-screen"),
    sanityFill: $("#sanity-fill"), btnAuto: $("#btn-auto"), btnSkip: $("#btn-skip"),
  };

  const SAVE_KEY = "iris_save_";
  // Reserve space above the actual textbox, including large fonts and rotated screens.
  new ResizeObserver(() => {
    const height = el.textbox.offsetHeight;
    if (height) game.style.setProperty("--dialog-height", height + "px");
    else game.style.removeProperty("--dialog-height");
  }).observe(el.textbox);
  const TIMER_KEY = "iris_timed";
  const BOND_NUM_KEY = "iris_bond_num";
  const readOption = key => {
    try { return localStorage.getItem(key); } catch { return null; }
  };
  const timed = () => readOption(TIMER_KEY) === "1";
  const showBondNum = () => readOption(BOND_NUM_KEY) !== "0";
  function toggleOption(key, previous) {
    try { localStorage.setItem(key, previous ? "0" : "1"); }
    catch { toast("浏览器未允许保存设置"); }
    panelMenu();
  }
  const NAME_TO_ID = {};
  Object.entries(CHARACTERS).forEach(([id, c]) => (NAME_TO_ID[c.name] = id));
  const SPEAKERS = new Set([...Object.keys(NAME_TO_ID), ...EXTRA_SPEAKERS]);

  /* ---------------- 剧本解析 ---------------- */
  let script = { lines: [], labels: {} };

  function parseScript(text) {
    const lines = [];
    const labels = {};
    let timer = null;
    let faces = [], chapter = "";
    text.split(/\r?\n/).forEach((raw, i) => {
      const s = raw.trim();
      if (!s || s.startsWith("//")) return;
      const src = i + 1;

      if (s.startsWith("#")) { labels[s.slice(1).trim()] = lines.length; return; }

      if (s.startsWith("@")) {
        const body = s.slice(1).trim();
        const sp = body.search(/\s/);
        const cmd = sp < 0 ? body : body.slice(0, sp);
        const arg = sp < 0 ? "" : body.slice(sp + 1).trim();
        // Attach metadata without shifting the program counters in older saves.
        if (cmd === "chapter") chapter = arg.split("|")[0];
        if (cmd === "face") {
          const [id, expr, form] = arg.split(/\s+/);
          if (CHARACTERS[id] && ["default", "tense", "warm"].includes(expr)) {
            faces.push({ id, expr, healed: form === "healed" });
          } else console.warn("Invalid portrait cue", src, arg);
          return;
        }
        if (cmd === "timer") {
          const [seconds, target] = arg.split(/\s+/);
          timer = { ms: Number(seconds) * 1000, target };
          return;
        }
        lines.push({ t: "cmd", cmd, arg, src, chapter });
        return;
      }

      if (/^[?？]\s/.test(s)) {   // 选项必须是"? "（问号后带空格），避免和"???："冲突
        // ? 选项文字 -> 标签 [效果] {条件}
        const m = s.slice(1).match(/^(.*?)\s*->\s*(\S+)\s*(?:\[(.*?)\])?\s*(?:\{(.*?)\})?\s*$/);
        if (!m) { console.warn(`第${src}行选项格式有误：`, s); return; }
        const opt = { text: m[1].trim(), target: m[2], effects: m[3] || "", cond: m[4] || "" };
        const last = lines[lines.length - 1];
        if (last && last.t === "choice") last.opts.push(opt);
        else lines.push({ t: "choice", opts: [opt], src, timer, chapter });
        timer = null;
        return;
      }

      // 角色台词：名字：内容   （名字@角色ID：内容 → 显示名字但高亮该角色）
      // 只有已登记的说话人（或带 @ 的写法）才算台词，避免把"信上写着："误判成人名
      const m = s.match(/^([^：:\s]{1,12})[：:](.*)$/);
      if (m && (SPEAKERS.has(m[1]) || m[1].includes("@"))) {
        let who = m[1], focus = null;
        if (who.includes("@")) [who, focus] = who.split("@");
        lines.push({ t: "say", who, focus: focus || NAME_TO_ID[who] || null, text: m[2].trim(), src, faces, chapter });
      } else {
        lines.push({ t: "say", who: "", focus: null, text: s, src, faces, chapter });
      }
      faces = [];
    });
    return { lines, labels };
  }

  async function loadStory() {
    const book = document.getElementById("story-bundle");
    if (book) {
      script = parseScript(JSON.parse(book.textContent));
      return;
    }
    const chapters = await Promise.all(STORY_FILES.map(async f => {
      const res = await fetch(f + "?v=7");
      if (!res.ok) throw new Error(f + " HTTP " + res.status);
      return res.text();
    }));
    script = parseScript(chapters.join("\n"));
  }

  /* ---------------- 状态 ---------------- */
  let S = null;            // 可存档的游戏状态
  let curPc = 0;           // 当前正在显示的行
  let typing = null;       // 打字机定时器
  let typingFinish = null; // 立即显示全文
  let fullText = "";
  let waitingTap = false;  // 文本已显示完，等待点击
  let blocked = false;     // 演出中（等待/章节卡），禁止点击
  let auto = false, skip = false, autoTimer = null;
  let log = [];
  let lastDecision = null;
  let sceneTimer, bgTimer;

  function freshState() {
    return { pc: 0, vars: { ...INITIAL_VARS }, clues: [], bg: "", chars: {}, amb: {}, flags: {}, player: DEFAULT_PLAYER_NAME };
  }

  // 当前好感档位（0 疏远 / 1 在意 / 2 心动 / 3 深爱）
  function tierOf(id) {
    const v = (S && S.vars[CHARACTERS[id].stat]) || 0;
    let t = 0;
    TIERS.forEach((th, i) => { if (v >= th) t = i; });
    return t;
  }
  // 男主对女主的称呼，随好感变化
  // 第 i 级称呼（i≥1）除了好感达标，还需要剧情里 @set call{i}_{id} 解锁（让“改口”先在剧情里发生）
  function callOf(id) {
    const c = CHARACTERS[id];
    if (!c || !c.calls) return "";
    const v = (S && S.vars[c.stat]) || 0;
    let r = c.calls[0][1];
    c.calls.forEach(([th, word], i) => {
      if (v >= th && (i === 0 || (S && S.flags[`call${i}_${id}`]))) r = word;
    });
    return r;
  }
  // 文本里的 {name} 替换成玩家名字，{call:silas} 替换成西拉斯当前对你的称呼
  const fmt = (t) => String(t)
    .replace(/\{call:(\w+)\}/g, (_, id) => callOf(id))
    .replace(/\{name\}/g, (S && S.player) || DEFAULT_PLAYER_NAME);

  /* ---------------- 变量与条件 ---------------- */
  function applyEffects(str) {
    if (!str) return;
    str.split(/[,，\s]+/).filter(Boolean).forEach((e) => {
      const m = e.match(/^(\w+)\s*([+\-=])\s*(-?\d+)$/);
      if (!m) { S.flags[e] = true; return; }   // 单独一个词 = 设置标记
      const [, k, op, vRaw] = m;
      const v = +vRaw;
      const cur = S.vars[k] || 0;
      const rawNext = op === "+" ? cur + v : op === "-" ? cur - v : v;
      S.vars[k] = CHARACTERS[k] ? Math.max(0, Math.min(100, rawNext)) : rawNext;
      if (k === "sanity") {
        S.vars.sanity = Math.max(0, Math.min(100, S.vars.sanity));
        if (op === "-" && v > 0) toast(`理智 -${v}`);
      }
      if (CHARACTERS[k] && v !== 0 && op !== "=" && !skip) {
        heartToast(k, op === "+" ? v : -v);
      }
    });
    updateHud();
  }

  function evalCond(str) {
    if (!str) return true;
    return str.split(/&|且/).every((part) => {
      const p = part.trim();
      if (!p) return true;
      if (p.startsWith("!")) return !S.flags[p.slice(1)];
      const m = p.match(/^(\w+)\s*(>=|<=|==|!=|>|<)\s*(-?\d+)$/);
      if (!m) return !!S.flags[p];
      const a = S.vars[m[1]] || 0, b = +m[3];
      switch (m[2]) {
        case ">=": return a >= b; case "<=": return a <= b;
        case ">": return a > b;   case "<": return a < b;
        case "==": return a === b; case "!=": return a !== b;
      }
    });
  }

  // 好感度最高的男主（用于分线）
  function topLead() {
    let best = null, bv = -Infinity;
    Object.values(CHARACTERS).forEach((c) => {
      const v = S.vars[c.stat] || 0;
      if (v > bv) { bv = v; best = c.stat; }
    });
    return best;
  }

  /* ---------------- 渲染 ---------------- */
  function setBg(id, instant) {
    clearTimeout(bgTimer);
    S.bg = id;
    SFX.score(["gate", "gallery", "mirror", "tower", "inner", "basement"].includes(id) ? "castle" : null);
    IrisArchive.collect(id);
    const url = BACKGROUNDS[id] ?? id;
    if (instant || IrisReader.reduced) {
      el.bg.classList.remove("fading");
      el.bg.style.backgroundImage = url ? `url(${url})` : "none";
      return;
    }
    el.bg.classList.add("fading");
    bgTimer = setTimeout(() => {
      el.bg.style.backgroundImage = url ? `url(${url})` : "none";
      el.bg.classList.remove("fading");
    }, 400);
  }

  function renderChars(focus) {
    const want = S.chars;
    el.chars.dataset.count = Object.keys(want).length;
    // 移除
    el.chars.querySelectorAll(".sprite").forEach((n) => {
      if (!want[n.dataset.id] && !n.dataset.removing) { n.dataset.removing = "1"; n.classList.remove("on"); setTimeout(() => n.remove(), 450); }
    });
    // 添加/更新
    Object.entries(want).forEach(([id, c]) => {
      let n = el.chars.querySelector(`.sprite[data-id="${id}"]:not([data-removing])`);
      const def = CHARACTERS[id];
      if (!def) return;
      const awake = def.awaken && !c.healed && (c.expr === def.awaken.expr || S.vars[def.stat] >= def.awaken.at);
      const img = awake ? def.images.awake : def.images.sheet;
      if (!n) {
        n = document.createElement("div");
        n.className = "sprite";
        n.dataset.id = id;
        el.chars.appendChild(n);
        requestAnimationFrame(() => requestAnimationFrame(() => n.classList.add("on")));
      }
      if (n.dataset.img !== img) {
        if (n.dataset.img && awake && !IrisReader.reduced) {
          n.classList.add("morph");
          setTimeout(() => n.classList.remove("morph"), 900);
        }
        n.dataset.img = img;
        n.style.backgroundImage = `url(${img})`;
      }
      n.dataset.face = awake ? "awake" : c.expr;
      n.classList.toggle("speaking", focus === id);
      n.classList.remove("pos-left", "pos-center", "pos-right");
      n.classList.add("pos-" + (c.pos || "center"));
      n.classList.toggle("dim", !!focus && focus !== id);
    });
  }

  function updateHud() {
    el.sanityFill.style.width = S.vars.sanity + "%";
    game.classList.toggle("low-sanity", S.vars.sanity < 40);
  }

  let toastTimer;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove("show"), 1600);
  }
  const bondFeed = document.createElement("div");
  bondFeed.id = "bond-feed";
  game.appendChild(bondFeed);

  function heartToast(id, delta) {
    const c = CHARACTERS[id];
    const up = delta > 0;
    const meter = c.meter || "好感";
    const sign = up ? `+${delta}` : `${delta}`;
    const head = showBondNum()
      ? `${up ? "✦" : "✧"} ${c.name} · ${meter} ${sign}`
      : `${up ? "✦" : "✧"} ${c.name} · ${meter}${up ? "上升" : "下降"}`;
    const sub = (up ? c.toastUp : c.toastDown) || `${c.name} 对你的印象发生了变化`;
    const d = document.createElement("div");
    d.className = "bond-pop " + (up ? "up" : "down");
    d.style.setProperty("--c", c.color);
    d.innerHTML = `<b>${esc(head)}</b><small>${esc(sub)}</small>`;
    bondFeed.appendChild(d);
    while (bondFeed.children.length > 3) bondFeed.firstElementChild.remove();
    setTimeout(() => d.classList.add("fade"), 2000);
    setTimeout(() => d.remove(), 2350);
  }

  function effect(name) {
    if (IrisReader.reduced) return;
    if (skip && name !== "glitch") return;
    if (name === "shake") {
      game.classList.remove("shake"); void game.offsetWidth; game.classList.add("shake");
      setTimeout(() => game.classList.remove("shake"), 520);
    } else if (name === "glitch") {
      game.classList.remove("glitch"); void game.offsetWidth; game.classList.add("glitch");
      setTimeout(() => game.classList.remove("glitch"), 750);
    } else {
      const d = document.createElement("div");
      d.style.position = "absolute"; d.style.inset = "0";
      d.className = "fx-" + name;
      el.fx.appendChild(d);
      setTimeout(() => d.remove(), 1700);
    }
  }

  /* ---------------- 打字机 ---------------- */
  const GLITCH_CHARS = "█▓░#？乱死逃她";
  function glitchify(t) {
    const s = S.vars.sanity;
    if (s >= 30 || IrisReader.reduced) return t;
    const rate = s < 15 ? 0.12 : 0.05;
    return [...t].map((ch) => (/\s/.test(ch) || Math.random() > rate ? ch : `\u0000${GLITCH_CHARS[Math.floor(Math.random() * GLITCH_CHARS.length)]}`)).join("");
  }

  function showText(who, text, focus) {
    clearTimeout(autoTimer);
    el.textbox.classList.remove("hidden");
    who = fmt(who);
    text = fmt(text);
    el.name.textContent = who === "旁白" ? "" : who;
    const c = focus && CHARACTERS[focus];
    el.name.style.color = c ? c.color : "";
    el.name.style.borderColor = c ? c.color : "";
    el.text.classList.toggle("narration", !who);
    renderChars(focus);
    IrisTouch.render(S.chars, tierOf, fmt);

    fullText = glitchify(text);
    const chars = [];
    for (let i = 0; i < fullText.length; i++) {
      if (fullText[i] === "\u0000") { chars.push({ g: true, ch: fullText[++i] }); }
      else chars.push({ g: false, ch: fullText[i] });
    }
    el.text.innerHTML = "";
    el.text.scrollTop = 0;
    el.next.classList.remove("show");
    waitingTap = false;
    log.push({ who, text });
    if (log.length > 150) log.shift();

    let i = 0;
    const speed = skip ? 0 : IrisReader.speed;
    const put = (c) => {
      if (c.g) { const sp = document.createElement("span"); sp.className = "glitch-char"; sp.textContent = c.ch; el.text.appendChild(sp); }
      else el.text.appendChild(document.createTextNode(c.ch));
    };
    const finish = () => {
      clearInterval(typing); typing = null;
      while (i < chars.length) put(chars[i++]);
      waitingTap = true;
      updateTextHint();
      el.next.classList.add("show");
      scheduleAuto();
    };
    if (speed === 0) { finish(); return; }
    typingFinish = finish;
    typing = setInterval(() => {
      if (document.hidden || !el.panel.classList.contains("hidden")) return;
      if (i < chars.length) put(chars[i++]); else finish();
    }, speed);
  }

  function scheduleAuto() {
    clearTimeout(autoTimer);
    if (document.hidden || !el.panel.classList.contains("hidden") || !el.ending.classList.contains("hidden")) return;
    if (skip) autoTimer = setTimeout(advance, 60);
    else if (auto) autoTimer = setTimeout(advance, (1200 + fullText.length * 55) * IrisReader.delay);
  }

  const hasMore = node => node.scrollHeight - node.scrollTop > node.clientHeight + 2;
  function updateChoiceHint() {
    el.choices.classList.toggle("more-below", el.choices.childElementCount > 0 && hasMore(el.choices));
  }
  new ResizeObserver(updateChoiceHint).observe(el.choices);
  el.choices.addEventListener("scroll", updateChoiceHint);
  function updateTextHint() {
    el.next.textContent = hasMore(el.text) ? "轻触下翻 ▾" : "▼";
  }
  el.text.addEventListener("scroll", updateTextHint);
  new ResizeObserver(updateTextHint).observe(el.text);

  /* ---------------- 执行 ---------------- */
  function jump(label) {
    if (!(label in script.labels)) { console.error("找不到标签：", label); toast("剧本错误：找不到 " + label); return false; }
    S.pc = script.labels[label];
    return true;
  }

  function step() {
    IrisTouch.dismiss();
    while (S.pc < script.lines.length) {
      const line = script.lines[S.pc];
      curPc = S.pc;
      S.pc++;

      if (line.t === "say") {
        for (const cue of line.faces) {
          const actor = S.chars[cue.id];
          if (!actor) continue;
          actor.expr = cue.expr;
          if (cue.healed) actor.healed = true;
        }
        showText(line.who, line.text, line.focus);
        return;
      }
      if (line.t === "choice") {
        if (S.mapMode) showMap(line.opts, S.mapMode); else showChoices(line.opts, line.timer);
        return;
      }
      if (runCmd(line) === "block") return;
    }
  }

  function runCmd({ cmd, arg, src }) {
    const args = arg.split(/\s+/);
    switch (cmd) {
      case "bg": setBg(args[0], args[1] === "instant"); break;
      case "show": {
        const [id, expr = "default", pos = "center"] = args;
        const realPos = ["left", "right", "center"].includes(expr) ? expr : pos;
        const realExpr = ["left", "right", "center"].includes(expr) ? "default" : expr;
        S.chars[id] = { expr: realExpr, pos: realPos };
        renderChars(null);
        break;
      }
      case "hide":
        if (args[0] === "all" || !args[0]) S.chars = {}; else delete S.chars[args[0]];
        renderChars(null);
        break;
      case "set": applyEffects(arg); break;
      case "jump": jump(args[0]); break;
      case "if": {
        const m = arg.match(/^(.*?)\s*->\s*(\S+)$/);
        if (m && evalCond(m[1])) jump(m[2]);
        break;
      }
      case "route": {
        // @route 前缀 [门槛] → 跳到 前缀_好感最高男主，例如 c1r_silas
        // 带门槛时，最高的人也没达到门槛 → 跳到 前缀_none（没有人来）
        const best = topLead();
        const need = args[1] ? +args[1] : null;
        if (need !== null && (S.vars[best] || 0) < need) jump(`${args[0]}_none`);
        else jump(`${args[0]}_${best}`);
        break;
      }
      case "clue": {
        const sp = arg.indexOf(" ");
        const id = arg.slice(0, sp);
        const [title, desc = ""] = arg.slice(sp + 1).split("|");
        S.flags[id] = true; // 线索 id 同时是一个标记，可在条件里使用
        if (!S.clues.find((c) => c.id === id)) {
          S.clues.push({ id, title: fmt(title), desc: fmt(desc).replace(/\\n/g, "\n") });
          toast(`获得线索：${title}`);
        }
        break;
      }
      case "effect": args.forEach(effect); break;
      case "sfx": {
        const [name, p] = args;
        if (name === "rain") { S.amb.rain = p !== "off"; p === "off" ? SFX.rainOff() : SFX.rainOn(); }
        else if (name === "drone") { S.amb.drone = p !== "off"; p === "off" ? SFX.droneOff() : SFX.droneOn(); }
        else if (!skip && SFX[name]) SFX[name](p ? +p : undefined);
        break;
      }
      case "toast": toast(fmt(arg)); break;
      case "map": {
        // @map 标题|副标题 → 下一组选项显示成古堡地图
        const [t, sub = ""] = arg.split("|");
        S.mapMode = { title: t, sub };
        break;
      }
      case "letter": {
        // @letter silas|正文（\n 换行）|署名
        const [who, body = "", sign = ""] = arg.split("|");
        showLetter(who.trim(), body, sign);
        return "block";
      }
      case "hud": el.hud.classList.toggle("hidden", args[0] === "off"); break;
      case "textbox": el.textbox.classList.toggle("hidden", args[0] === "off"); break;
      case "wait": {
        if (skip) break;
        blocked = true;
        el.next.classList.remove("show");
        sceneTimer = setTimeout(() => { blocked = false; step(); }, +args[0] || 1000);
        return "block";
      }
      case "chapter": {
        const [t, sub = ""] = arg.split("|");
        el.chapter.querySelector(".inner").innerHTML = `${sub ? `<small>${sub}</small>` : ""}${t}`;
        el.chapter.classList.add("show");
        el.textbox.classList.add("hidden");
        blocked = true;
        stopSkip();
        autosave();
        sceneTimer = setTimeout(() => {
          el.chapter.classList.remove("show");
          sceneTimer = setTimeout(() => { blocked = false; step(); }, 600);
        }, 2600);
        return "block";
      }
      case "end": {
        const sp = arg.indexOf(" ");
        const id = sp < 0 ? arg : arg.slice(0, sp);
        const [t, d = ""] = (sp < 0 ? id : arg.slice(sp + 1)).split("|");
        showEnding(id, t, d);
        return "block";
      }
      default: console.warn(`第${src}行未知指令 @${cmd}`);
    }
    // 理智归零
    if (S.vars.sanity <= 0 && !S.flags.__zero && "sanity_zero" in script.labels) {
      S.flags.__zero = true;
      jump("sanity_zero");
    }
  }

  let clock = null;
  function stopClock() {
    if (!clock) return;
    cancelAnimationFrame(clock.frame);
    clock.bar.remove();
    clock = null;
  }

  function updateClock() {
    if (!clock) return;
    const c = clock;
    cancelAnimationFrame(c.frame);
    c.start = null;
    c.bar.hidden = !timed();
    if (c.bar.hidden || document.hidden || !el.panel.classList.contains("hidden")) return;
    const tick = now => {
      if (c !== clock) return;
      if (c.start !== null) c.left -= now - c.start;
      c.start = now;
      c.bar.querySelector("b").textContent = Math.max(0, Math.ceil(c.left / 1000)) + " 秒";
      c.bar.style.setProperty("--remaining", Math.max(0, c.left / c.duration));
      if (c.left <= 0) choose(c.fallback, true);
      else c.frame = requestAnimationFrame(tick);
    };
    c.frame = requestAnimationFrame(tick);
  }
  document.addEventListener("visibilitychange", () => {
    updateClock();
    clearTimeout(autoTimer);
    if (!document.hidden && waitingTap) scheduleAuto();
  });

  function choose(o, expired = false) {
    stopClock();
    lastDecision = capture(curPc);
    const label = fmt(o.text).split("|")[0];
    el.choices.replaceChildren();
    mapEl.classList.add("hidden");
    S.mapMode = null;
    log.push({ who: expired ? "时限已到" : "▶", text: label });
    applyEffects(o.effects);
    if (jump(o.target)) { autosave(S.pc); step(); }
  }

  function showChoices(opts, timer) {
    stopSkip();
    clearTimeout(autoTimer);
    el.next.classList.remove("show");
    el.choices.innerHTML = "";
    el.choices.scrollTop = 0;
    const shownAt = Date.now();
    const shown = opts.filter(o => evalCond(o.cond));
    const fallback = timer && shown.find(o => o.target === timer.target);
    if (fallback && timer.ms > 0) {
      const bar = document.createElement("div");
      bar.className = "choice-clock";
      bar.innerHTML = '<span>倒计时结束后选择 ◆</span><b></b>';
      el.choices.appendChild(bar);
      clock = { bar, fallback, duration: timer.ms, left: timer.ms };
      updateClock();
    }
    shown.forEach((o, idx) => {
      const b = document.createElement("button");
      if (o === fallback) b.classList.add("fallback");
      b.textContent = glitchify(fmt(o.text)).replace(/\u0000/g, "");
      if (o.cond && /sanity\s*</.test(o.cond)) b.classList.add("eerie");
      if (o.cond && /\bc5_true_ready\b/.test(o.cond)) b.classList.add("true-choice");
      b.style.animationDelay = idx * 0.08 + "s";
      b.onclick = (e) => {
        e.stopPropagation();
        if (Date.now() - shownAt < 450) return; // 防止连点推进文字时误选
        choose(o);
      };
      el.choices.appendChild(b);
    });
    updateChoiceHint();
  }

  /* ---------------- 古堡地图 ---------------- */
  // 地图选项写法：? 地点名|一句描述|角色ID -> 标签 [效果] {条件}
  const mapEl = document.createElement("div");
  mapEl.id = "map"; mapEl.className = "hidden";
  game.appendChild(mapEl);

  function showMap(opts, mode) {
    stopSkip();
    clearTimeout(autoTimer);
    el.next.classList.remove("show");
    el.textbox.classList.add("hidden");
    const shownAt = Date.now();
    const cards = opts.filter((o) => evalCond(o.cond)).map((o, idx) => {
      const [place, desc = "", who = ""] = fmt(o.text).split("|").map((x) => x.trim());
      const c = CHARACTERS[who];
      const avatar = c ? `<div class="map-ava" style="background-image:url(${c.images.default});border-color:${c.color}"></div>` : `<div class="map-ava none">✦</div>`;
      return `<button class="map-card" data-i="${idx}" style="animation-delay:${idx * 0.08}s">${avatar}<div class="map-txt"><b>${esc(place)}</b><small>${esc(desc)}</small>${c ? `<em style="color:${c.color}">${esc(c.name)}</em>` : ""}</div></button>`;
    });
    const shown = opts.filter((o) => evalCond(o.cond));
    mapEl.innerHTML = `<div class="map-inner"><div class="map-head"><small>${esc(fmt(mode.sub || "CASTLE MAP"))}</small>${esc(fmt(mode.title))}</div><div class="map-grid">${cards.join("")}</div></div>`;
    mapEl.classList.remove("hidden");
    mapEl.querySelectorAll(".map-card").forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        if (Date.now() - shownAt < 450) return;
        const o = shown[+b.dataset.i];
        choose(o);
      };
    });
  }

  /* ---------------- 信件 ---------------- */
  const letterEl = document.createElement("div");
  letterEl.id = "letter"; letterEl.className = "hidden";
  game.appendChild(letterEl);

  function showLetter(who, body, sign) {
    stopSkip();
    clearTimeout(autoTimer);
    el.textbox.classList.add("hidden");
    el.next.classList.remove("show");
    blocked = true;
    const text = fmt(body).replace(/\\n/g, "\n");
    letterEl.innerHTML = `<div class="paper paper-${esc(who)}"><div class="paper-body">${esc(text)}</div>${sign ? `<div class="paper-sign">${esc(fmt(sign))}</div>` : ""}<div class="paper-tip">点击收起</div></div>`;
    letterEl.classList.remove("hidden");
    log.push({ who: "✉", text: text + (sign ? " ——" + fmt(sign) : "") });
    const openedAt = Date.now();
    letterEl.onclick = (e) => {
      e.stopPropagation();
      if (Date.now() - openedAt < 600) return;
      const paper = letterEl.querySelector(".paper");
      if (hasMore(paper)) {
        paper.scrollTop += paper.clientHeight * 0.85;
        return;
      }
      letterEl.classList.add("hidden");
      letterEl.onclick = null;
      blocked = false;
      step();
    };
  }

  function advance() {
    if (blocked || el.choices.children.length || !mapEl.classList.contains("hidden") || !el.panel.classList.contains("hidden") ||
        !el.title.classList.contains("hidden") || !el.ending.classList.contains("hidden")) return;
    if (typing) { typingFinish(); return; }
    if (waitingTap && !skip && hasMore(el.text)) {
      el.text.scrollTop += el.text.clientHeight * 0.85;
      scheduleAuto();
      return;
    }
    if (waitingTap) { waitingTap = false; step(); }
  }

  function stopSkip() {
    if (!skip) return;
    skip = false;
    el.btnSkip.classList.remove("active");
  }

  /* ---------------- 结局 ---------------- */
  function showEnding(id, title, desc) {
    SFX.score(null);
    stopSkip(); auto = false; el.btnAuto.classList.remove("active");
    IrisArchive.remember(id, title);
    el.hud.classList.add("hidden");
    el.textbox.classList.add("hidden");
    el.ending.classList.remove("ending-true", "ending-he", "ending-ne", "ending-be");
    const labelEl = el.ending.querySelector(".ending-label");
    let label = "END";
    if (id.startsWith("te_")) { label = "TRUE END"; el.ending.classList.add("ending-true"); }
    else if (id.startsWith("he_")) { label = "HAPPY END"; el.ending.classList.add("ending-he"); }
    else if (id.startsWith("ne_")) { label = "NORMAL END · 陌路"; el.ending.classList.add("ending-ne"); }
    else if (id.startsWith("be_") || id.startsWith("bad_") || id === "no_one") { label = "BAD END"; el.ending.classList.add("ending-be"); }
    if (labelEl) labelEl.textContent = label;
    const heading = $("#ending-title");
    heading.textContent = fmt(title);
    const suffix = heading.textContent.match(/（[^）]+）$/);
    if (suffix) {
      heading.textContent = heading.textContent.slice(0, suffix.index);
      const name = document.createElement("small");
      name.textContent = suffix[0];
      heading.appendChild(name);
    }
    $("#ending-desc").textContent = fmt(desc);
    el.ending.classList.remove("hidden");
    // 防止玩家连点时误触“返回标题”
    $("#ending-retry").hidden = !lastDecision;
    const letter = $("#ending-letter");
    letter.hidden = !/^(he|te)_/.test(id);
    letter.onclick = () => IrisArchive.open(null, id.split("_")[1]);
    const buttons = el.ending.querySelectorAll("button");
    buttons.forEach(b => b.disabled = true);
    sceneTimer = setTimeout(() => buttons.forEach(b => b.disabled = false), 1200);
  }

  /* ---------------- 存档 ---------------- */
  function capture(pc) {
    const data = { ...S, pc, version: 3, anchor: IrisAnchors.at(pc), chapter: script.lines[pc].chapter,
      time: Date.now(), preview: log.at(-1)?.text.slice(0, 24) || "" };
    if (script.lines[pc]?.t === "choice" && !S.mapMode) {
      data.prompt = { name: el.name.textContent, text: el.text.textContent };
    }
    return structuredClone(data);
  }
  function saveTo(slot, pc = curPc) {
    try {
      localStorage.setItem(SAVE_KEY + slot, JSON.stringify({ ...capture(pc), lastDecision }));
      if (slot !== "auto") toast("已存档");
    } catch {
      toast("存档失败，请检查浏览器存储空间");
    }
  }
  function autosave(pc = curPc) { saveTo("auto", pc); }
  function readSlot(slot) { try { return JSON.parse(localStorage.getItem(SAVE_KEY + slot)); } catch { return null; } }

  function resetPlayback() {
    stopClock();
    IrisTouch.dismiss();
    clearInterval(typing); typing = null;
    clearTimeout(sceneTimer); clearTimeout(bgTimer); clearTimeout(autoTimer);
    clearTimeout(toastTimer); el.toast.classList.remove("show");
    el.chapter.classList.remove("show");
    el.textbox.classList.add("hidden");
    el.next.classList.remove("show");
    stopSkip(); auto = false; el.btnAuto.classList.remove("active");
    waitingTap = blocked = false;
    lastDecision = null;
  }

  function restore(data, slot) {
    const pc = IrisAnchors.resolve(data);
    if (pc === null) {
      openPanel("无法读取存档", "<p>剧本已更新，无法准确定位此段剧情。原存档已保留，请选择其他存档。</p>");
      return false;
    }
    resetPlayback();
    const { lastDecision: retry, prompt, anchor, ...state } = data;
    S = { ...freshState(), ...state, pc };
    const retryPc = IrisAnchors.resolve(retry);
    if (retryPc !== null && script.lines[retryPc].t === "choice") {
      lastDecision = { ...retry, pc: retryPc, version: 3, anchor: IrisAnchors.at(retryPc) };
    }
    // v1 autosaves already applied the effects, but kept the PC at the choice.
    const line = script.lines[S.pc];
    if (slot === "auto" && (!S.version || S.version === 1) && line?.t === "choice") {
      const matches = line.opts.filter(o => fmt(o.text).split("|")[0].slice(0, 24) === S.preview);
      if (matches.length === 1) jump(matches[0].target);
    }
    mapEl.classList.add("hidden"); letterEl.classList.add("hidden"); letterEl.onclick = null;
    bondFeed.innerHTML = "";
    el.chars.innerHTML = "";
    setBg(S.bg, true);
    renderChars(null);
    updateHud();
    SFX.stopAll();
    if (S.amb.rain) SFX.rainOn();
    if (S.amb.drone) SFX.droneOn();
    log = [];
    startPlay();
    if (prompt) {
      el.name.textContent = prompt.name;
      el.text.textContent = prompt.text;
      el.text.classList.toggle("narration", !prompt.name);
      el.textbox.classList.remove("hidden");
    }
    step();
    return true;
  }

  /* ---------------- 面板 ---------------- */
  function openPanel(title, html) {
    IrisTouch.dismiss();
    el.hud.inert = el.choices.inert = el.title.inert = mapEl.inert = true;
    el.panelTitle.textContent = title;
    el.panelBody.innerHTML = html;
    el.panel.classList.remove("hidden");
    el.panelBody.scrollTop = 0;
    updateClock();
    clearTimeout(autoTimer);
  }
  function closePanel() {
    el.hud.inert = el.choices.inert = el.title.inert = mapEl.inert = false;
    el.panel.classList.add("hidden");
    updateClock();
    if (waitingTap) scheduleAuto();
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function slotLabel(slot, name) {
    const d = readSlot(slot);
    if (!d) return `${name}<small>空</small>`;
    const chapter = d.chapter || script.lines[d.pc]?.chapter || "";
    return `${name}　${esc(chapter)}<small>${new Date(d.time).toLocaleString("zh-CN")} · ${esc(d.preview || "")}</small>`;
  }

  function bondsHtml() {
    const showNum = showBondNum();
    return `<div class="bonds">` + Object.entries(CHARACTERS).map(([id, c]) => {
      const val = S.vars[c.stat] || 0;
      const pct = Math.max(0, Math.min(100, val));
      const t = tierOf(id);
      const hearts = TIERS.map((_, i) => `<i class="${i <= t && val >= TIERS[i] ? "on" : ""}" style="--c:${c.color}"></i>`).join("");
      const call = callOf(id);
      const locked = S.flags["route_" + id] ? `<span class="bond-lock">个人线</span>` : "";
      const nextTh = TIERS.find((x) => x > val);
      const nextTip = showNum
        ? (nextTh ? ` · 距「${TIER_NAMES[TIERS.indexOf(nextTh)]}」还差 ${nextTh - val}` : " · 已达深爱")
        : "";
      const valHtml = showNum ? `<span class="bond-val">${val} / 100</span>` : "";
      const ticksHtml = showNum ? `<div class="bond-ticks"><span style="left:0">0</span><span style="left:30%">30</span><span style="left:50%">50 锁线</span><span style="left:80%">80 深爱</span></div>` : "";
      return `<div class="bond"><div class="bond-top"><b style="color:${c.color}">${esc(c.name)}</b><span class="bond-meter">${esc(c.meter || "好感")} · ${esc(TIER_NAMES[t])}</span>${locked}${valHtml}<span class="bond-hearts">${hearts}</span></div>
        <div class="bond-bar"><div class="bond-bar-fill" style="width:${pct}%;background:${c.color}"></div><i class="tick" style="left:30%"></i><i class="tick lock" style="left:50%"></i><i class="tick" style="left:60%"></i><i class="tick" style="left:80%"></i></div>${ticksHtml}
        <p>${esc(fmt((c.tierHints || [])[t] || ""))}${call ? `<br><small>他叫你：“${esc(fmt(call))}”${esc(nextTip)}</small>` : ""}</p></div>`;
    }).join("") + `</div>`;
  }

  function panelBonds() {
    openPanel("人物羁绊", bondsHtml() + `<p style="color:var(--paper-dim);font-size:12px;margin:10px 0 0">※ 第三章结尾：最高羁绊 ≥ 50 锁个人线；第五章终局：羁绊 ≥ 80（深爱）可达成 HE / 真结局，不足 80 将走向陌路。</p>`);
  }

  function panelNotes() {
    const list = S.clues.length
      ? S.clues.map((c) => `<div class="clue"><b>${esc(c.title)}</b><p>${esc(c.desc)}</p></div>`).join("")
      : `<p style="color:var(--paper-dim)">还没有收集到线索。</p>`;
    openPanel("调查笔记", `<h3 class="notes-h">羁绊</h3>${bondsHtml()}<h3 class="notes-h">线索</h3>${list}`);
  }
  function panelLog() {
    openPanel("回顾", log.map((l) => `<div class="log-line">${l.who ? `<span class="who">${esc(l.who)}</span>` : ""}${esc(l.text)}</div>`).join("") || "（空）");
    el.panelBody.scrollTop = el.panelBody.scrollHeight;
  }
  function panelSaveLoad(mode) {
    const slots = [1, 2, 3].map((n) => `<button class="slot" data-slot="${n}">${slotLabel(n, "存档 " + n)}</button>`).join("");
    const autoSlot = mode === "load" ? `<button class="slot" data-slot="auto">${slotLabel("auto", "自动存档")}</button>` : "";
    openPanel(mode === "save" ? "存档" : "读档", autoSlot + slots);
    el.panelBody.querySelectorAll(".slot").forEach((b) => {
      b.onclick = () => {
        const slot = b.dataset.slot;
        if (mode === "save") { saveTo(slot); panelSaveLoad("save"); }
        else { const d = readSlot(slot); if (!d) return; closePanel(); restore(d, slot); }
      };
    });
  }
  function panelMenu() {
    openPanel("菜单", `
      <div class="menu-chapter">${esc(script.lines[curPc]?.chapter || "鸢尾古堡")}</div>
      <div class="menu-grid">
      <button class="menu-btn" data-m="save">存档</button>
      <button class="menu-btn" data-m="load">读档</button>
      <button class="menu-btn" data-m="archive">回忆长廊</button>
      <button class="menu-btn" data-m="settings">阅读与声音</button>
      </div>
      <button class="menu-btn" data-m="timed">限时选择 · ${timed() ? "开" : "关"}<small>部分险境倒计时结束后自动选择 ◆ 项</small></button>
      <button class="menu-btn" data-m="bondnum">好感数值显示：${showBondNum() ? "开（显示具体数值）" : "关（仅提示升降）"}</button>
      <button class="menu-btn" data-m="title">返回标题</button>`);
    el.panelBody.querySelectorAll(".menu-btn").forEach((b) => {
      b.onclick = () => {
        const m = b.dataset.m;
        if (m === "save") panelSaveLoad("save");
        else if (m === "load") panelSaveLoad("load");
        else if (m === "archive") IrisArchive.open(closePanel);
        else if (m === "settings") IrisReader.open(openPanel, panelMenu);
        else if (m === "timed") toggleOption(TIMER_KEY, timed());
        else if (m === "bondnum") toggleOption(BOND_NUM_KEY, showBondNum());
        else { closePanel(); backToTitle(); }
      };
    });
  }

  /* ---------------- 标题 / 流程 ---------------- */
  function startPlay() {
    mapEl.classList.add("hidden"); letterEl.classList.add("hidden");
    el.title.classList.add("hidden");
    el.ending.classList.add("hidden");
    el.hud.classList.remove("hidden");
    el.choices.innerHTML = "";
    blocked = false;
  }

  function newGame(player) {
    resetPlayback();
    S = freshState();
    if (player) S.player = player;
    log = [];
    bondFeed.innerHTML = "";
    el.chars.innerHTML = "";
    setBg("black", true);
    updateHud();
    SFX.stopAll();
    startPlay();
    step();
  }

  function askName() {
    S = freshState();
    openPanel("你的名字", `
      <p style="color:var(--paper-dim);margin-top:0">邀请函上的名字被雨水洇开了。<br>你叫什么？</p>
      <input id="name-input" maxlength="6" value="${esc(DEFAULT_PLAYER_NAME)}" autocomplete="off" />
      <p style="color:var(--blood-bright);font-size:12px">※ 守则第五条：不要告诉任何人你的真名。</p>
      <button class="menu-btn" id="name-ok">就叫这个名字</button>`);
    const inp = $("#name-input");
    const ok = () => {
      const v = inp.value.trim().replace(/[{}<>]/g, "") || DEFAULT_PLAYER_NAME;
      closePanel();
      newGame(v);
    };
    $("#name-ok").onclick = ok;
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") ok(); });
  }

  function backToTitle() {
    resetPlayback();
    SFX.stopAll();
    SFX.score(null);
    el.hud.classList.add("hidden");
    el.choices.innerHTML = "";
    el.chars.innerHTML = "";
    bondFeed.innerHTML = "";
    el.ending.classList.add("hidden");
    mapEl.classList.add("hidden"); letterEl.classList.add("hidden"); letterEl.onclick = null; blocked = false;
    el.title.classList.remove("hidden");
    $("#btn-continue").disabled = !readSlot("auto");
  }

  /* ---------------- 事件 ---------------- */
  game.addEventListener("click", (e) => {
    if (e.target.closest("button, #panel, #title-screen, #ending-screen, #map, #letter, dialog")) return;
    if (skip) { stopSkip(); return; }
    advance();
  });
  document.addEventListener("keydown", (e) => {
    if ($("#archive").open || $("#moon").open) return;
    if (e.code === "Escape" && !el.panel.classList.contains("hidden")) { closePanel(); return; }
    if (e.target.closest("button, input, summary, dialog")) return;
    if (e.code === "Space" || e.code === "Enter") { e.preventDefault(); advance(); }
  });

  el.hud.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    e.stopPropagation();
    const act = b.dataset.act;
    IrisTouch.dismiss();
    if (blocked) return;
    if (act === "bonds") panelBonds();
    else if (act === "notes") panelNotes();
    else if (act === "log") panelLog();
    else if (act === "menu") panelMenu();
    else if (act === "auto") {
      auto = !auto; b.classList.toggle("active", auto);
      if (waitingTap) scheduleAuto();
    } else if (act === "skip") {
      skip = !skip; b.classList.toggle("active", skip);
      if (skip && typing) typingFinish();
      else if (waitingTap) scheduleAuto();
    }
  });
  $("#panel-close").onclick = closePanel;
  el.panel.addEventListener("click", (e) => { if (e.target === el.panel) closePanel(); });

  el.title.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    SFX.unlock();
    const a = b.dataset.title;
    if (a === "new") askName();
    else if (a === "moon") IrisMoon.open();
    else if (a === "settings") IrisReader.open(openPanel, closePanel);
    else if (a === "continue") { const d = readSlot("auto"); if (d) restore(d, "auto"); }
    else if (a === "archive") IrisArchive.open();
    else if (a === "load") { S = S || freshState(); panelSaveLoad("load"); }
  });
  $("#ending-back").onclick = backToTitle;
  $("#ending-archive").onclick = () => IrisArchive.open();
  $("#ending-retry").onclick = () => {
    if (lastDecision && restore(lastDecision)) autosave();
  };

  /* ---------------- 启动 ---------------- */
  loadStory().then(() => {
    IrisAnchors.init(script);
    IrisArchive.init(script.lines, ["auto", 1, 2, 3].map(readSlot));
    $("#btn-continue").disabled = !readSlot("auto");
    $(".title-tip").textContent = "建议佩戴耳机 · 竖屏游玩";
    el.title.inert = false;
    // Only warm the cast on startup. Backgrounds and gallery art load as needed.
    for (const actor of Object.values(CHARACTERS)) {
      const image = new Image();
      image.src = actor.images.sheet;
    }
  }).catch((err) => {
    console.error(err);
    $(".title-tip").textContent = "邀请函未能送达，请刷新重试";
    alert("剧本加载失败，请通过本地服务器或 GitHub Pages 打开（不能直接双击 html 文件）。");
  });

  // 调试用
  window.__iris = { get state() { return S; }, get script() { return script; }, jump: (l) => { jump(l); step(); } };
})();
