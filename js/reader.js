/* Preferences are device-wide, independent of playthroughs and save slots. */
const IrisReader = (() => {
  "use strict";
  const key = "iris_reader";
  const defaults = {
    size: 1, speed: 1, delay: 1, volume: 65, muted: false, score: true,
    reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
  };
  const settings = { ...defaults };
  const presets = {
    size: ["精致", "标准", "大字"],
    speed: ["慢速", "标准", "快速", "即显"],
    delay: ["舒缓", "标准", "紧凑"],
  };
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved) {
      for (const [k, options] of Object.entries(presets)) {
        if (Number.isInteger(saved[k]) && options[saved[k]]) settings[k] = saved[k];
      }
      for (const k of ["muted", "reduced", "score"]) {
        if (typeof saved[k] === "boolean") settings[k] = saved[k];
      }
      if (Number.isInteger(saved.volume) && saved.volume >= 0 && saved.volume <= 100) settings.volume = saved.volume;
    }
  } catch { /* Use defaults if storage is blocked or invalid. */ }

  function apply() {
    document.documentElement.dataset.size = ["small", "normal", "large"][settings.size];
    document.documentElement.classList.toggle("reduced", settings.reduced);
    SFX.setVolume(settings.volume / 100);
    SFX.setMuted(settings.muted);
    SFX.setScoreEnabled(settings.score);
  }
  apply();

  function open(openPanel, exit) {
    function group(name, caption) {
      const buttons = presets[name].map((label, i) =>
        `<button data-option="${name}" data-value="${i}">${label}</button>`).join("");
      return `<fieldset><legend>${caption}</legend><div class="reader-row">${buttons}</div></fieldset>`;
    }
    openPanel("阅读与声音", `<div id="reader">
      <div class="reader-sample">血月之夜，古堡会邀请一位客人。</div>
      ${group("size", "对话字号")}
      ${group("speed", "文字出现速度")}
      ${group("delay", "自动播放间隔")}
      <div class="reader-audio">
        <label for="reader-volume">音量</label>
        <input type="range" id="reader-volume" min="0" max="100" step="1">
        <output for="reader-volume"></output>
        <button data-switch="muted">静音</button>
      </div>
      <button data-switch="score">主线与约会配乐<small>回忆长廊的配乐可在长廊内单独开关</small></button>
      <button data-switch="reduced">减弱闪烁与晃动<small>关闭强光、震屏、低理智乱码和动态滤镜</small></button>
      <div class="reader-actions"><button data-reset>恢复默认</button><button data-exit>完成</button></div>
      <p role="status" hidden>浏览器禁止保存设置，仅本次有效。</p>
    </div>`);
    const root = document.getElementById("reader");
    const volume = root.querySelector("input");

    function sync() {
      for (const b of root.querySelectorAll("[data-option]")) {
        b.setAttribute("aria-pressed", settings[b.dataset.option] === Number(b.dataset.value));
      }
      for (const b of root.querySelectorAll("[data-switch]")) {
        b.setAttribute("aria-pressed", settings[b.dataset.switch]);
      }
      volume.value = settings.volume;
      root.querySelector("output").textContent = settings.volume + "%";
    }
    function change() {
      apply();
      sync();
      try { localStorage.setItem(key, JSON.stringify(settings)); }
      catch { root.querySelector("[role=status]").hidden = false; }
    }
    sync();
    volume.oninput = () => {
      settings.volume = volume.valueAsNumber;
      settings.muted = false;
      change();
    };
    root.onclick = e => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.hasAttribute("data-exit")) return exit();
      if (b.hasAttribute("data-reset")) Object.assign(settings, defaults);
      if (b.dataset.option) settings[b.dataset.option] = Number(b.dataset.value);
      if (b.dataset.switch) settings[b.dataset.switch] = !settings[b.dataset.switch];
      change();
    };
  }

  return {
    open,
    get speed() { return [65, 38, 17, 0][settings.speed]; },
    get delay() { return [1.6, 1, 0.65][settings.delay]; },
    get reduced() { return settings.reduced; },
  };
})();
