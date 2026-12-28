/* Persistent collection, separate from the current playthrough. */
const IrisArchive = (() => {
  "use strict";

  const dialog = document.getElementById("archive");
  const shelf = document.getElementById("archive-shelf");
  const detail = document.getElementById("archive-detail");
  const close = dialog.querySelector(".archive-close");
  const music = dialog.querySelector(".music-switch");
  let enabled = true;
  try { enabled = localStorage.getItem("iris_music") !== "0"; } catch { /* Session only. */ }
  music.setAttribute("aria-pressed", enabled);
  music.onclick = () => {
    enabled = !enabled;
    music.setAttribute("aria-pressed", enabled);
    try { localStorage.setItem("iris_music", enabled ? "1" : "0"); } catch { /* Session only. */ }
    SFX.gallery(enabled);
  };
  dialog.addEventListener("close", () => { if (!dialog.open) SFX.gallery(false); });
  const endings = new Map();
  const common = ["bad_eighth", "bad_ninth", "no_one"];
  const kinds = { he: "HE", be: "BE", ne: "陌路", te: "真结局" };
  const paintings = {
    cg_silas_memory: { lead: "silas", title: "碎窗下的白鸢尾", bg: "library", clues: ["memory2", "memory3"], hint: "在藏书室，试着抓住他戴手套的手腕。" },
    cg_cain_cross: { lead: "cain", title: "米拉的十字架", bg: "chapel", clues: ["mira_cross"], hint: "第三天去找凯恩，收下他留给你的东西。" },
    cg_noel_hands: { lead: "noel", title: "瓷手的茧", bg: "basement", clues: ["cocoon"], hint: "第三天，去地下室看看他指间的黑线。" },
  };
  const clues = {
    bad_eighth: "当理智耗尽，古堡便会记住你。",
    bad_ninth: "第四夜的白裙子，会向你索要一样东西。",
    no_one: "第五夜前，试着和所有人保持距离。",
    he: "让羁绊达到深爱，在门前将真名交给他。",
    be: "在最后一扇门前，听从镜子里的声音。",
    ne: "在最后一扇门前，为自己保留名字。",
    te: "除了深爱，也要听见镜中人的痛苦。",
  };
  let opener;
  const artUrl = path => new URL(path, document.baseURI).href;

  function read(key) {
    try {
      const data = JSON.parse(localStorage.getItem(key));
      if (data && typeof data === "object" && !Array.isArray(data)) return data;
    } catch { /* A malformed collection must not block the story. */ }
    return {};
  }

  function record(key, id, value) {
    const data = read(key);
    if (data[id]) return;
    data[id] = value;
    try { localStorage.setItem(key, JSON.stringify(data)); }
    catch { /* Keep the ending accessible when storage is unavailable. */ }
  }

  function collect(id) {
    if (Object.hasOwn(paintings, id)) record("iris_cg", id, true);
  }

  function init(lines, slots) {
    for (const line of lines) {
      if (line.cmd !== "end") continue;
      const [head, desc = ""] = line.arg.split("|");
      const [id, ...title] = head.split(" ");
      endings.set(id, { title: title.join(" ") || id, desc });
    }
    // Only recover pictures that are guaranteed by an old ending or a saved scene.
    const seen = read("iris_endings");
    for (const [id, art] of Object.entries(paintings)) {
      const matched = slots.some(save => {
        if (!save) return false;
        if (save.bg === id || art.clues.some(key => save.flags?.[key])) return true;
        return Array.isArray(save.clues) && save.clues.some(c => art.clues.includes(c?.id));
      });
      if (seen["he_" + art.lead] || matched) collect(id);
    }
  }

  function render(which) {
    const seen = read("iris_endings");
    const album = read("iris_cg");
    const count = (ids, data) => ids.filter(id => data[id]).length + " / " + ids.length;
    for (const btn of dialog.querySelectorAll("[data-tab]")) {
      btn.setAttribute("aria-pressed", btn.dataset.tab === which);
      btn.querySelector("span").textContent = {
        cg: count(Object.keys(paintings), album),
        endings: count([...endings.keys()], seen),
        letters: IrisLetters.count() + " / 3",
      }[btn.dataset.tab];
    }
    shelf.dataset.page = which;
    if (which === "letters") {
      IrisLetters.render(shelf);
    } else if (which === "endings") {
      const groups = [...Object.keys(CHARACTERS), "common"];
      shelf.innerHTML = groups.map((lead, i) => {
        const c = CHARACTERS[lead];
        const ids = c ? Object.keys(kinds).map(k => k + "_" + lead) : common;
        return `<section class="archive-route" style="--accent:${c?.color || "#cc967a"};--art:url('${artUrl(c?.images.default || BACKGROUNDS.gate)}')">
          <div class="route-heading"><small>${["Ⅰ","Ⅱ","Ⅲ","Ⅳ"][i]}</small><strong>${c?.name || "古堡迷途"}</strong><span>${count(ids, seen)}</span></div>
          <div class="seals">${ids.map((id, index) => {
            const label = c ? kinds[id.split("_")[0]] : ["理智", "第四夜", "第五夜"][index];
            return `<button data-entry="${id}" class="${seen[id] ? "found" : ""}" aria-label="${c?.name || "古堡迷途"} · ${label} · ${seen[id] ? "已解锁" : "未解锁"}"><i></i>${label}</button>`;
          }).join("")}</div></section>`;
      }).join("") + '<p>轻触印记，重读结局或查看线索</p>';
    } else {
      shelf.innerHTML = Object.entries(paintings).map(([id, art], i) => {
        const c = CHARACTERS[art.lead];
        const image = album[id] ? BACKGROUNDS[id] : BACKGROUNDS[art.bg];
        return `<button class="painting ${album[id] ? "found" : ""}" data-entry="${id}" style="--art:url('${artUrl(image)}');--accent:${c.color}">
          <small>0${i+1}　/　${c.name}</small><strong>${album[id] ? art.title : "尚未唤醒"}</strong>
          <span>${album[id] ? "查看原画" : "查看线索"}　›</span></button>`;
      }).join("") + "<p>故事中遇见的插画，会永远留在这里</p>";
    }
    shelf.scrollTop = 0;
  }

  function view(button) {
    opener = button;
    const id = button.dataset.entry;
    const art = paintings[id];
    const unlocked = button.classList.contains("found");
    const lead = CHARACTERS[art ? art.lead : id.split("_")[1]];
    const title = unlocked ? (art || endings.get(id)).title : "尚未唤醒";
    const hint = art?.hint || clues[id] || clues[id.split("_")[0]];
    const full = !!art && unlocked;
    detail.classList.toggle("full-art", full);
    detail.innerHTML = `<button class="detail-back">‹　返回图鉴</button>
      ${full ? '<img alt="">' : ""}
      <div class="inscription"><small></small><h3></h3><p></p></div>`;
    detail.querySelector("small").textContent = (lead?.name || "古堡迷途") + "　·　" +
      (unlocked ? (art ? "回忆插画" : "结局回顾") : "解锁线索");
    detail.querySelector("h3").textContent = title;
    detail.querySelector("p").textContent = unlocked ? (art ? "轻触画面，隐藏或显示文字" : endings.get(id).desc) : hint;
    if (full) {
      const img = detail.querySelector("img");
      img.src = BACKGROUNDS[id];
      img.alt = title;
    } else {
      detail.style.setProperty("--scene", `url("${artUrl(BACKGROUNDS[art?.bg || "gallery"])}")`);
    }
    detail.classList.remove("hidden");
    shelf.inert = dialog.querySelector("nav").inert = dialog.querySelector("header").inert = true;
    detail.querySelector("button").focus();
  }

  function back() {
    detail.className = "hidden";
    detail.replaceChildren();
    shelf.inert = dialog.querySelector("nav").inert = dialog.querySelector("header").inert = false;
    opener?.focus({preventScroll: true});
  }

  dialog.addEventListener("click", e => {
    const btn = e.target.closest("button");
    if (btn === close) dialog.close();
    else if (btn?.dataset.tab) render(btn.dataset.tab);
    else if (btn?.dataset.entry) view(btn);
    else if (btn?.classList.contains("detail-back")) back();
    else if (detail.classList.contains("full-art")) detail.classList.toggle("clear-art");
  });
  function dismissDetail(e) {
    if (!detail.classList.contains("hidden")) { e.preventDefault(); back(); }
    else if (shelf.dataset.page === "letters" && IrisLetters.back()) e.preventDefault();
  }
  dialog.addEventListener("cancel", dismissDetail);
  dialog.addEventListener("keydown", e => {
    if (e.key === "Escape") dismissDetail(e);
  });

  return {
    init, collect,
    remember(id, title) { record("iris_endings", id, title); },
    open(onClose, letter) {
      render(letter ? "letters" : "endings");
      if (onClose) dialog.addEventListener("close", onClose, { once: true });
      dialog.showModal();
      SFX.gallery(enabled);
      if (letter) shelf.querySelector(`[data-letter="${letter}"]`)?.click();
    },
  };
})();
