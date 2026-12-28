/* Moonlit dates have their own progress and never touch the main script or saves. */
const IrisMoon = (() => {
  "use strict";
  const dialog = document.querySelector("#moon");
  const $ = selector => dialog.querySelector(selector);
  const ids = Object.keys(MOON_STORIES);
  const storageKey = "iris_moon";
  const earned = new Set();
  const key = (id, index) => id + "-" + index;
  const allKeys = ids.flatMap(id => MOON_STORIES[id].choices.map((_, i) => key(id, i)));
  let lead, story, path, finishTyping, transition, persistent = true, shelfTop = 0;

  function read() {
    try {
      const data = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(data)) for (const k of data) if (allKeys.includes(k)) earned.add(k);
    } catch { /* Keep session progress when storage is unavailable. */ }
  }

  function cancel() {
    finishTyping?.();
    clearTimeout(transition);
    dialog.classList.remove("unframed");
  }

  const close = '<button data-moon-close aria-label="返回标题">×</button>';
  const back = '<button data-moon-home aria-label="返回月下之约">‹</button>';
  const marks = (id, index) => earned.has(key(id, index));
  const complete = () => earned.size === allKeys.length;

  function tokenIcon(id, index) {
    return `<i class="moon-token" data-token="${key(id, index)}" aria-hidden="true" style="--x:${ids.indexOf(id) * 50}%;--y:${index * 100}%"></i>`;
  }

  function menu(box = false) {
    cancel();
    read();
    dialog.dataset.page = box ? "box" : "invites";
    const letters = ids.map((id, i) => {
      const date = MOON_STORIES[id];
      const count = date.choices.filter((_, j) => marks(id, j)).length;
      return `<button data-date="${id}" style="--art:url('${MOON_ART[id].still}')">
        <small>0${i + 1}　·　${date.place}</small>
        <b>${date.title}</b>
        <span>${CHARACTERS[id].name}<i aria-label="已收集 ${count} 件信物">${count ? "◆" : "◇"} ${count === 2 ? "◆" : "◇"}</i></span>
      </button>`;
    });
    const photo = complete()
      ? '<button data-photo>✦　集齐信物 · 拍一张合影　›</button>'
      : `<p class="photo-hint">再收集 ${allKeys.length - earned.size} 件信物，解锁合影</p>`;
    const collection = ids.map(id => `<section>
      <h3>${CHARACTERS[id].name}</h3>
      ${MOON_STORIES[id].choices.map((choice, i) => marks(id, i) ?
        `<button data-memory="${id}" data-index="${i}">${tokenIcon(id, i)}<b>${choice.token}　›</b><span>${choice.note}</span></button>` :
        `<button data-date="${id}" class="undiscovered">◇　赴约，试试第${i ? "二" : "一"}种回答　›</button>`
      ).join("")}
    </section>`);
    dialog.innerHTML = `<div class="moon-menu" style="--sky:url('${MOON_ART.cain.scene}')">
      <header>${box ? back : ""}<small>MOONLIT　·　IRIS</small>
        <h2>${box ? "信物匣" : "月下之约"}</h2>${close}</header>
      ${box ? `<div class="keepsakes">${photo}${collection.join("")}</div>` :
       `<div class="invitations">${letters.join("")}</div>
        <button data-box>信物匣 <span data-count>${earned.size} / ${allKeys.length}</span>　›</button>`}
      <footer>${!persistent ? "无法保存信物，仅本次有效" : box ? "轻触信物，重温那一刻" : complete() ? "信物匣里多了一张相纸" : "独立番外 · 今晚想和谁见面？"}</footer>
    </div>`;
    if (box) $(".keepsakes").scrollTop = shelfTop;
    if (dialog.open) (box ? $("[data-moon-home]") : $("[data-date]")).focus({preventScroll:true});
  }

  function setScene(id) {
    cancel();
    lead = id;
    story = MOON_STORIES[id];
    dialog.dataset.lead = id;
    dialog.style.setProperty("--scene", `url("${MOON_ART[id].scene}")`);
    dialog.style.setProperty("--still", `url("${MOON_ART[id].still}")`);
    dialog.innerHTML = `<div class="moon-landscape"></div>
      <div class="sprite on pos-center" style="background-image:url('${CHARACTERS[id].images.sheet}')"></div>
      <div class="moon-still"></div>
      <div class="motes" aria-hidden="true">${Array.from({length:18}, (_, i) =>
        `<i style="left:${(i * 47) % 99}%;top:${(i * 29) % 91}%;animation-delay:-${i * 1.67}s;animation-duration:${6 + i % 7}s"></i>`
      ).join("")}</div>
      <div class="moon-bar">${back}<span>${story.place}　·　${story.title}</span>${close}</div>
      <div class="moon-action"></div>`;
  }

  function write(element, text) {
    const delay = IrisReader.speed;
    if (!delay) { element.textContent = text; return; }
    const start = performance.now();
    let frame;
    finishTyping = () => {
      cancelAnimationFrame(frame);
      element.textContent = text;
      finishTyping = null;
    };
    function tick() {
      const n = 1 + Math.floor((performance.now() - start) / delay);
      if (n >= text.length) return finishTyping();
      element.textContent = text.slice(0, n);
      frame = requestAnimationFrame(tick);
    }
    tick();
  }

  function play(lines, after, finale = false) {
    dialog.dataset.page = finale ? "finale" : "story";
    const actor = $(":scope > .sprite");
    const startFace = actor?.dataset.face || "default";
    $(".moon-action").innerHTML = `<button data-moon-next>
      <span class="moon-dialogue"><b></b><span aria-live="polite"></span><i>◆</i></span>
      </button><button data-prev>‹ 上一句</button>`;
    const next = $("[data-moon-next]");
    const prev = $("[data-prev]");
    function line(at) {
      finishTyping?.();
      const [speaker, words] = lines[at];
      const label = speaker === "he" ? CHARACTERS[lead].name : speaker === "me" ? "我" : speaker || "旁白";
      if (actor) {
        actor.dataset.face = lines.slice(0, at + 1).reverse().find(row => row[2])?.[2] || startFace;
        actor.classList.toggle("listening", speaker === "me");
      }
      $(".moon-dialogue b").textContent = label;
      next.setAttribute("aria-label", label + "，" + words + " 点击继续");
      write($(".moon-dialogue span"), words);
      prev.disabled = !at;
      prev.onclick = () => line(at - 1);
      next.onclick = () => {
        if (finishTyping) return finishTyping();
        if (at + 1 === lines.length) after();
        else line(at + 1);
      };
    }
    line(0);
    next.focus({preventScroll:true});
  }

  function choose() {
    dialog.dataset.page = "choose";
    $(".moon-action").innerHTML = `<div class="moon-options">
      ${story.choices.map(({label}, i) =>
        `<button data-path="${i}">${label}${marks(lead, i) ? "<small>已读</small>" : ""}</button>`
      ).join("")}</div>`;
    $("[data-path]").focus({preventScroll:true});
  }

  // All gestures have a button equivalent. There is no fail timer.
  const rituals = {
    silas: { hint: "跟随怀表，轻点亮起的舞步", labels: ["迈步", "靠近", "转身"], end: "再留一拍", points: [[50,16],[80,66],[20,66]] },
    cain: { hint: "依次轻点或划过三颗星", labels: ["第一颗星", "第二颗星", "第三颗星"], end: "流星来了", points: [[18,57],[49,23],[82,46]] },
    noel: { hint: "轻点纸船，替他点亮三盏灯", labels: ["第一盏灯", "第二盏灯", "第三盏灯"], end: "顺流而下", points: [[22,52],[72,32],[58,76]] },
  };
  const star = '<svg viewBox="0 0 60 60" aria-hidden="true"><path d="M30 2Q32 28 58 30Q32 32 30 58Q28 32 2 30Q28 28 30 2" fill="currentColor"/></svg>';
  const boat = `<svg viewBox="0 0 84 64" aria-hidden="true">
    <path d="M42 21Q29 18 42 1Q54 21 42 21" fill="#fffbd2" class="flame"/>
    <path d="M34 34V21H50V34" fill="currentColor" stroke="#f4d99c"/>
    <path d="M3 23L42 35L81 23L63 48H21Z" fill="currentColor" stroke="#fff0c4" stroke-width="1.5"/>
    <path d="M3 23L36 48L42 35L48 48L81 23L42 35Z" fill="#fff3cf" opacity=".65"/>
    <path d="M15 53H69M27 57H53M33 61H59" stroke="currentColor" opacity=".7"/>
  </svg>`;

  function ritual() {
    dialog.dataset.page = "ritual";
    const {hint, labels, points, end} = rituals[lead];
    const stars = lead === "cain", boats = lead === "noel";
    const [first, second, third] = points;
    const scene = stars ?
      `<svg class="star-lines" viewBox="0 0 100 100" aria-hidden="true">
        <path d="M${first} L${second} ${third}" stroke-dasharray="1 2"/>
        <path d="M${first} L${second}"/><path d="M${second} L${third}"/>
      </svg>` : boats ? "" : '<div class="dial"><i></i></div>';
    $(".moon-action").innerHTML = `<div class="gesture">${scene}
      ${points.map(([x, y], i) => `<button data-step="${i}" aria-label="${labels[i]}" style="left:${x}%;top:${y}%">
        ${stars ? star : boats ? boat : labels[i]}</button>`).join("")}
      </div><div class="ritual-hint" role="status"></div>`;
    const board = $(".gesture");
    const nodes = Array.from(board.querySelectorAll("button"));
    const order = [];
    function sync() {
      const done = order.length;
      $(".ritual-hint").textContent = done === 3 ? end : `${hint}　${done} / 3`;
      nodes.forEach((button, i) => {
        button.disabled = order.includes(i) || (!boats && i !== done);
        button.classList.toggle("lit", order.includes(i));
      });
      if (!stars && !boats) $(".dial i").style.transform = `rotate(${done * 120}deg)`;
      if (stars && done > 1) board.querySelectorAll("path")[done - 1].classList.add("traced");
      if (done === 3) {
        board.classList.add("complete");
        transition = setTimeout(() => play(story.outro, () => award(false), true), IrisReader.reduced ? 120 : 1150);
      } else nodes.find(btn => !btn.disabled).focus({preventScroll:true});
    }
    function activate(i) {
      if (i < 0 || nodes[i].disabled) return;
      if (lead === "silas") SFX.mechanicalClick();
      order.push(i);
      sync();
    }
    nodes.forEach((btn, i) => btn.onclick = () => activate(i));
    if (stars) {
      function trace(e) {
        if (!e.isPrimary || (!e.buttons && e.type !== "pointerdown")) return;
        const hit = document.elementFromPoint(e.clientX, e.clientY);
        activate(nodes.indexOf(hit?.closest("button")));
      }
      board.onpointerdown = trace;
      board.onpointermove = trace;
    }
    sync();
  }

  function award(review) {
    const { token, note } = story.choices[path];
    if (!review) {
      shelfTop = 0;
      read();
      earned.add(key(lead, path));
      try { localStorage.setItem(storageKey, JSON.stringify([...earned])); }
      catch { persistent = false; }
    }
    dialog.dataset.page = "award";
    $(".moon-bar").innerHTML = `${review ? '<button data-box aria-label="返回信物匣">‹</button>' : back}
      <span>${story.title}</span>${close}`;
    $(".moon-action").innerHTML = `<button data-show-art aria-label="轻触查看完整插画"></button>
      <div class="moon-reward">
        ${tokenIcon(lead, path)}
        <small>${review ? "珍藏信物" : "获得信物"}　·　${CHARACTERS[lead].name}</small>
        <h3 data-award>${token}</h3>
        <p>「${note}」</p>
        <div><button data-replay>重回选择</button>
        ${review ? '<button data-box>返回信物匣</button>' : `<button data-box>${complete() ? "合影已解锁" : "查看信物匣"}</button>`}</div>
        <small>${persistent ? "轻触画面欣赏原画" : "无法保存信物，仅本次有效"}</small>
      </div>`;
    $("[data-show-art]").focus({preventScroll:true});
  }

  function photo() {
    if (!complete()) return;
    cancel();
    dialog.dataset.lead = "group";
    dialog.style.setProperty("--scene", `url("${BACKGROUNDS.hall}")`);
    dialog.style.setProperty("--still", `url("${MOON_PHOTO}")`);
    const trio = ids.map(id =>
      `<div class="sprite on pos-center" data-face="warm" style="background-image:url('${CHARACTERS[id].images.sheet}')"></div>`
    ).join("");
    dialog.innerHTML = `<div class="moon-landscape"></div><div class="moon-trio">${trio}</div>
      <div class="moon-still"></div>
      <div class="moon-bar"><button data-box aria-label="返回信物匣">‹</button><span>第七件信物</span>${close}</div>
      <div class="moon-action"></div>`;
    play(MOON_BONUS, () => {
      $(".moon-action").innerHTML = '<button data-shutter>按下快门</button>';
      const shutter = $("[data-shutter]");
      shutter.focus();
      shutter.onclick = () => {
        SFX.mechanicalClick(true);
        dialog.dataset.page = "award";
        $(".moon-action").innerHTML = `<button data-show-art aria-label="轻触查看完整合影"></button>
          <div class="moon-reward"><small>相纸背面　·　致拍照的人</small>
          <h3>没数到的三</h3>
          <p>「我们三个都在看你。<br>所以这张照片里，谁也没少。」</p>
          <div><button data-box>收进信物匣</button></div>
          <small>轻触画面欣赏原画</small></div>`;
        $("[data-show-art]").focus();
      };
    });
  }

  dialog.addEventListener("click", event => {
    const b = event.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if ("moonClose" in d) dialog.close();
    else if ("moonHome" in d) menu();
    else if ("box" in d) {
      if (dialog.dataset.page === "invites") shelfTop = 0;
      menu(true);
    } else if ("photo" in d) {
      shelfTop = $(".keepsakes").scrollTop;
      photo();
    } else if (d.date) {
      setScene(d.date);
      play(story.intro, choose);
    } else if (d.memory) {
      shelfTop = $(".keepsakes").scrollTop;
      setScene(d.memory);
      path = Number(d.index);
      award(true);
    } else if ("showArt" in d) dialog.classList.toggle("unframed");
    else if ("replay" in d) {
      setScene(lead);
      choose();
    } else if ("path" in d) {
      path = Number(d.path);
      play(story.choices[path].lines, ritual);
    }
  });

  dialog.addEventListener("cancel", event => {
    if (dialog.dataset.page === "invites") return;
    event.preventDefault();
    if (dialog.classList.contains("unframed")) dialog.classList.remove("unframed");
    else if ($(".moon-bar [data-box]")) menu(true);
    else menu();
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    cancel();
    dialog.replaceChildren();
    SFX.stopAll();
    SFX.score(null);
  });
  return {
    open() {
      dialog.style.setProperty("--tokens", `url("${MOON_TOKENS}")`);
      menu();
      dialog.showModal();
      SFX.score("moon");
    },
  };
})();
